import { inset } from "../form.ts";
import { drawBox, label, noteRoom, type Label } from "../label.ts";
import type { Edge, Flow, FlowNode, Section } from "../parse.ts";
import { MARGIN, mean, setLines, TIP, widest, type Point, type Scene, type Shape } from "../scene.ts";
import { wrap, type Line, type Weight } from "../text.ts";
import { TYPE, type KeyPlace } from "../theme.ts";

// Lanes run along the main axis and nodes along the cross axis: "right" puts main on x, "down" puts it on y.
export type Direction = "right" | "down";
export interface FlowOptions {
  direction: Direction;
  /** Widest line of text in a box, in px. */
  measure: number;
  legend?: KeyPlace;
}

const NODE_GAP = 24;
const PASS_GAP = 18;
const LINK_GAP = { right: 84, down: 52 };
/** The most a lane with room to spare adds to each of its gaps. */
const SPARE_GAP = 44;
/** How far a lane may pass the longest one, on either side, to make a line straight. */
const OVERHANG = 12;
const GROUP_PAD = 20;
const TRACK = 14;
const LABEL_LEADING = 21;
const HEADING_LEADING = 22;
const SIDE_HEADING = 112;
const ZONE_PAD = 20;
const ZONE_LABEL = 28;

/** The lines of a label, broken only where the author did, and the height they take. */
const labelLines = (text: string, weight: Weight = "medium"): Line[] => (text ? wrap(text, TYPE.body, weight, 1e6) : []);
const labelHeight = ({ label }: Edge): number => labelLines(label).length * LABEL_LEADING;
const zoneLabel = (text: string): number => ZONE_LABEL + (labelLines(text, "bold").length - 1) * LABEL_LEADING;

/** A node, or the point where a long edge passes through a lane. */
interface Slot {
  id: string;
  node: FlowNode | null;
  words: Label | null;
  lane: number;
  /** Extent along the cross axis: of the box, and of the space kept free around it. */
  size: number;
  room: number;
  /** Extent of the box along the main axis; the box is centred in its lane. */
  depth: number;
  /** Extra space before and after it for the frame of its group. */
  lead: number;
  trail: number;
  center: number;
  /** Whether its note goes above it, rather than below. */
  noteAbove: boolean;
  via: string;
}
/** Where edges of one kind meet a side of a slot. */
interface Port {
  slot: Slot;
  side: "start" | "end";
  segments: Segment[];
  at: number;
  labelled: boolean;
}
/** An edge between neighbours in one lane, drawn straight across the gap between them. */
interface Link {
  edge: Edge;
  /** The neighbour written first, whichever way the edge points. */
  first: Slot;
  second: Slot;
  /** Whether another edge runs back between the same two. */
  paired: boolean;
}
interface Group {
  lane: number;
  label: Line[];
  first: Slot;
  last: Slot;
  before: number;
  after: number;
}
/**
 * The part of an edge that crosses one gutter, always from the lower lane to the higher.
 * A loop joins two nodes of one lane: it goes out into the gutter and comes back.
 */
interface Segment {
  edge: Edge;
  near: Slot;
  far: Slot;
  reversed: boolean;
  loop: boolean;
  from: Port;
  to: Port;
  /** For a loop, where it turns back. */
  track: number;
  gutter: number;
}
interface Heading {
  title: Line[];
  sub: Line[];
  width: number;
}
const headingHeight = ({ title, sub }: Heading): number => title.length * HEADING_LEADING + sub.length * LABEL_LEADING;
interface LaneBox {
  slots: Slot[];
  size: number;
  main: number;
  heading: Heading;
}
interface Placed {
  lanes: LaneBox[];
  segments: Segment[];
  links: Link[];
  groups: Group[];
  /** Lines cross a gutter in S-curves that all share the stretch from `bend` to `level`, so two cross only when their ends are in opposite orders. */
  gutters: { main: number; size: number; bend: number; level: number }[];
  /** Where each zone's frame starts before its first lane, and ends after its last. */
  zones: { first: number; last: number; before: number; after: number; low: number; high: number }[];
  main: number;
  crossStart: number;
  cross: number;
}

/** Move centres as little as possible from where they want to be, keeping their order and gaps (isotonic regression), the first no lower than `low` and the last no higher than `high`. The heavier ones move less. */
export function settle(apart: number[], wanted: number[], { low = -Infinity, high = Infinity, weights = wanted.map(() => 1) } = {}): number[] {
  // apart[i] is the least distance between centres i and i + 1.
  const offsets = [0];
  apart.forEach((distance, i) => offsets.push(offsets[i] + distance));
  const blocks: { sum: number; weight: number; count: number }[] = [];
  wanted.forEach((want, i) => {
    let block = { sum: (want - offsets[i]) * weights[i], weight: weights[i], count: 1 };
    for (let last = blocks.at(-1); last && last.sum / last.weight > block.sum / block.weight; last = blocks.at(-1)) {
      blocks.pop();
      block = { sum: last.sum + block.sum, weight: last.weight + block.weight, count: last.count + block.count };
    }
    blocks.push(block);
  });
  return blocks.flatMap((block) => new Array<number>(block.count).fill(block.sum / block.weight)).map((base, i) => Math.max(low, Math.min(high - offsets.at(-1)!, base)) + offsets[i]);
}

function place(section: Section, { direction, measure }: FlowOptions): Placed {
  const down = direction === "down";
  const slotOf = new Map<FlowNode, Slot>();
  const linked = (a?: FlowNode, b?: FlowNode) => section.edges.some(({ from, to }) => (from === a && to === b) || (from === b && to === a));
  const lanes = section.lanes.map((lane, index): LaneBox => {
    // Across the page a lane is as wide as its widest box, so the others need not break their lines sooner.
    const widths = down ? [] : lane.nodes.filter(({ form }) => form !== "decision").map((node) => label(node, measure).text);
    const slots = lane.nodes.map((node, i): Slot => {
      // Across the page, arrows meet a box at its sides, so a note can go above or below it unless a neighbour is linked there.
      const [free, freeBelow] = [!linked(lane.nodes[i - 1], node), !linked(node, lane.nodes[i + 1])];
      const above = free && !(freeBelow && i >= lane.nodes.length / 2);
      const outside = !down && node.form === "box" && (free || freeBelow);
      const words = label(node, Math.max(measure, ...widths), outside);
      const size = down ? Math.max(84, words.width) : words.height;
      const slot: Slot = { id: node.id, node, words, lane: index, size, room: size, depth: 0, lead: above ? noteRoom(words) : 0, trail: above ? 0 : noteRoom(words), center: 0, noteAbove: above, via: "" };
      slotOf.set(node, slot);
      return slot;
    });
    const size = Math.max(down ? 0 : 100, ...slots.map(({ words }) => (down ? words!.height : words!.width)));
    const room = down ? SIDE_HEADING : size;
    const title = lane.title ? wrap(lane.title, TYPE.heading, "bold", room) : [];
    const sub = lane.sub ? wrap(lane.sub, TYPE.body, "medium", room) : [];
    const heading = { title, sub, width: Math.ceil(Math.max(widest(title, TYPE.heading, "bold"), widest(sub, TYPE.body, "medium"))) };
    return { slots, size: Math.max(size, down ? headingHeight(heading) : heading.width), main: 0, heading };
  });

  // Ports: edges of one kind leave from one point and arrive at one. Labels sit at arrowheads, so there each label has its own.
  const ports = new Map<string, Port>();
  const portOf = (slot: Slot, side: Port["side"], edge: Edge, loop: string, arriving: boolean): Port => {
    const key = [slot.id, side, loop, ...(slot.via ? [] : [edge.role, edge.dashed, arriving ? edge.label : "", arriving])].join("\0");
    let port = ports.get(key);
    if (!port) ports.set(key, (port = { slot, side, segments: [], at: 0, labelled: false }));
    return port;
  };
  const segments: Segment[] = [];
  const links: Link[] = [];
  const connect = (edge: Edge, near: Slot, far: Slot, reversed: boolean, loop = false) => {
    const to = portOf(far, loop ? "end" : "start", edge, loop ? "in" : "", !reversed);
    const segment: Segment = { edge, near, far, reversed, loop, from: portOf(near, "end", edge, loop ? "out" : "", reversed), to, track: 0, gutter: near.lane };
    segment.from.segments.push(segment);
    segment.to.segments.push(segment);
    segments.push(segment);
  };
  for (const edge of section.edges) {
    if (edge.from.lane === edge.to.lane) {
      const { slots } = lanes[edge.from.lane];
      const [from, to] = [slotOf.get(edge.from)!, slotOf.get(edge.to)!];
      const { nodes } = section.lanes[edge.from.lane];
      const step = nodes.indexOf(edge.to) - nodes.indexOf(edge.from);
      if (Math.abs(step) > 1) {
        connect(edge, from, to, false, true);
        continue;
      }
      const paired = section.edges.some((other) => other.from === edge.to && other.to === edge.from);
      links.push({ edge, first: step > 0 ? from : to, second: step > 0 ? to : from, paired });
      continue;
    }
    const reversed = edge.from.lane > edge.to.lane;
    const [near, far] = reversed ? [slotOf.get(edge.to)!, slotOf.get(edge.from)!] : [slotOf.get(edge.from)!, slotOf.get(edge.to)!];
    let last = near;
    for (let lane = near.lane + 1; lane < far.lane; lane++) {
      const via = [edge.from.id, edge.to.id, edge.role, edge.dashed].join(" ");
      const pass: Slot = { id: `${via} @${lane}`, node: null, words: null, lane, size: 2, room: 2, depth: 0, lead: 0, trail: 0, center: 0, noteAbove: true, via };
      lanes[lane].slots.push(pass);
      connect(edge, last, pass, reversed);
      last = pass;
    }
    connect(edge, last, far, reversed);
  }

  const labelWidth = (edge: Edge) => widest(labelLines(edge.label), TYPE.body, "medium");
  /** Whether the edge's arrowhead, and so its label, is in this segment. */
  const arrives = (segment: Segment) => segment.loop || (segment.reversed ? segment.near : segment.far).via === "";
  const sides = new Map<string, Port[]>();
  for (const port of ports.values()) {
    if (port.slot.via) continue;
    const key = `${port.slot.id}\0${port.side}`;
    sides.set(key, [...(sides.get(key) ?? []), port]);
    port.labelled = port.segments.some((s) => s.edge.label !== "" && arrives(s) && (s.reversed ? port === s.from : port === s.to));
  }
  const steps = new Map<Port[], number>();
  for (const group of sides.values()) {
    const { slot } = group[0];
    const labels = group.filter((port) => port.labelled).map((port) => Math.max(...port.segments.map((s) => labelWidth(s.edge))));
    const longest = Math.max(0, ...labels);
    const tallest = Math.max(0, ...group.filter((port) => port.labelled).flatMap((port) => port.segments.map((s) => labelHeight(s.edge))));
    const step = labels.length === 0 ? 18 : down ? longest + 24 : tallest + 5;
    steps.set(group, step);
    slot.size = Math.max(slot.size, (group.length - 1) * step + (labels.length && !down ? 50 : 32));
    slot.room = Math.max(slot.room, slot.size, labels.length ? (group.length - 1) * step + 2 * (down ? longest + 14 : tallest + 4) : 0);
  }

  // Boxes of a lane that are nearly the same size are made the same.
  for (const { slots } of lanes) {
    const plain = slots.filter(({ node }) => node && node.form !== "decision");
    const largest = Math.max(0, ...plain.map(({ size }) => size));
    for (const slot of plain) if (slot.size > largest * (down ? 0.62 : 0.85)) [slot.size, slot.room] = [largest, Math.max(slot.room, largest)];
  }

  for (const { edge, paired } of links) {
    const lane = lanes[edge.from.lane];
    const long = labelWidth(edge);
    lane.size = Math.max(lane.size, down ? (long ? 2 * (labelHeight(edge) + (paired ? 19 : 7)) : 0) : 2 * (long + (paired ? 28 : 18)));
  }
  // Boxes in a lane share one depth. A diamond, and down the page a pill, would lose its shape to that.
  const own = ({ node }: Slot) => node!.form === "decision" || (down && node!.form === "pill");
  const natural = ({ words }: Slot) => (down ? words!.height : words!.width);
  for (const lane of lanes) {
    const real = lane.slots.filter((slot) => !slot.via);
    const shared = Math.max(down ? 0 : Math.max(100, lane.heading.width), ...real.filter((slot) => !own(slot)).map(natural));
    for (const slot of real) slot.depth = own(slot) ? natural(slot) : shared;
  }
  const groups: Group[] = section.lanes.flatMap((lane, index) =>
    lane.groups.map((text, group): Group => {
      const members = lane.nodes.filter((node) => node.group === group).map((node) => slotOf.get(node)!);
      const [first, last] = [members[0], members.at(-1)!];
      const host = lanes[index];
      // Across the page, a line from the neighbour above comes in through the middle of the frame's top.
      const entered = links.some(({ second }) => second === first);
      const label = wrap(text, TYPE.body, "bold", down ? 1e6 : entered ? host.size / 2 - 10 : host.size);
      const long = widest(label, TYPE.body, "bold");
      // Down the page, lines reach the first box from above, so the label must end before the first of them.
      const ports = sides.get(`${first.id}\0start`) ?? [];
      const reach = ((ports.length - 1) / 2) * (steps.get(ports) ?? 0);
      first.lead += down ? Math.max(GROUP_PAD, long + 28 + Math.max(0, reach) - first.room / 2) : GROUP_PAD + label.length * LABEL_LEADING;
      last.trail += GROUP_PAD;
      if (!down) host.size = Math.max(host.size, entered ? 2 * (long + 10) : long);
      return { lane: index, label, first, last, before: 0, after: 0 };
    }),
  );
  // Across the page, a zone's label must fit the frame even around one narrow lane.
  if (!down) {
    section.zones.forEach((text, zone) => {
      const host = lanes[section.lanes.findIndex((lane) => lane.zone === zone)];
      host.size = Math.max(host.size, widest(labelLines(text, "bold"), TYPE.body, "bold"));
    });
  }
  const linksBetween = (a: Slot, b: Slot) => links.filter(({ first, second }) => first === a && second === b);
  const spare = lanes.map(() => 0);
  /** Least distance between the centres of two neighbours. */
  const apart = (a: Slot, b: Slot) => {
    const joined = linksBetween(a, b);
    const wide = Math.max(0, ...joined.map(({ edge }) => labelWidth(edge)));
    const gap = joined.length ? Math.max(LINK_GAP[direction], wide ? (down ? wide + 34 : Math.max(...joined.map(({ edge }) => labelHeight(edge))) + 30) : 0) : a.via || b.via ? PASS_GAP : NODE_GAP;
    const grouped = a.node && b.node && a.node.group >= 0 && a.node.group === b.node.group;
    return a.room / 2 + a.trail + gap + (a.via || b.via || grouped ? 0 : spare[a.lane]) + b.lead + b.room / 2;
  };
  const distances = (slots: Slot[]) => slots.slice(1).map((slot, i) => apart(slots[i], slot));
  /** Runs of nodes that no passing edge may split: those in one group, and linked neighbours. */
  const runs = (slots: Slot[]) => {
    const out: Slot[][] = [];
    slots.forEach((slot, i) => {
      const last = slots[i - 1];
      const tied = last && ((slot.node!.group >= 0 && slot.node!.group === last.node!.group) || linksBetween(last, slot).length > 0);
      if (tied) out.at(-1)!.push(slot);
      else out.push([slot]);
    });
    return out;
  };

  // Every lane stays within the stretch the longest one takes, and spends what it has to spare on its gaps.
  const reach = (slots: Slot[]): [number, number] => [slots[0].room / 2 + slots[0].lead, slots.at(-1)!.room / 2 + slots.at(-1)!.trail];
  const length = ({ slots }: LaneBox) => (slots.length ? distances(slots).reduce((sum, distance) => sum + distance, 0) + reach(slots)[0] + reach(slots)[1] : 0);
  const lengths = lanes.map(length);
  const longest = Math.max(...lengths);
  lanes.forEach((lane, i) => (spare[i] = Math.min(SPARE_GAP, (longest - lengths[i]) / Math.max(1, lane.slots.length - 1))));
  let overhang = 0;
  const arrange = (lane: LaneBox, wanted: number[], weights: number[]) => {
    const { slots } = lane;
    if (!slots.length) return;
    // Lines passing through can make a lane longer than that; then nothing bounds it.
    const bound = length(lane) <= longest + 0.5 ? { low: reach(slots)[0] - longest / 2 - overhang, high: longest / 2 + overhang - reach(slots)[1] } : {};
    settle(distances(slots), wanted, { ...bound, weights }).forEach((center, i) => (slots[i].center = center));
  };

  // Pull each slot toward its neighbours. The author's order of nodes stands; only passing edges move between them.
  for (const lane of lanes) {
    const real = lane.slots.filter((slot) => !slot.via);
    if (!real.length) continue;
    const start = reach(real)[0] - length(lane) / 2;
    settle(distances(real), real.map(() => start)).forEach((center, i) => (real[i].center = center));
  }
  const before = new Map<Slot, Slot[]>();
  const after = new Map<Slot, Slot[]>();
  for (const { near, far, loop } of segments) {
    if (loop) continue;
    before.set(far, [...(before.get(far) ?? []), near]);
    after.set(near, [...(after.get(near) ?? []), far]);
  }
  for (let round = 0; round < 24; round++) {
    const forward = round % 2 === 0;
    // The gaps are wide by now; let them give a little where that makes a line straight.
    if (round === 20) {
      spare.forEach((gap, i) => (spare[i] = gap / 2));
      overhang = OVERHANG;
    }
    for (const lane of forward ? lanes : lanes.toReversed()) {
      // A slot with nothing to line up with gives way to those that have.
      const weight = new Map<Slot, number>();
      const wanted = new Map(
        lane.slots.map((slot) => {
          const [above, below] = [before.get(slot) ?? [], after.get(slot) ?? []];
          const off = (other: Slot) => Math.abs(other.center - slot.center);
          // One line in and one out: better to be straight under one of them than halfway between.
          const both = above.length === 1 && below.length === 1 ? (off(above[0]) <= off(below[0]) ? above : below) : [...above, ...below];
          const near = round >= 20 ? both : forward ? above : below;
          weight.set(slot, near.length ** 2 + 0.02);
          return [slot, near.length ? median(near.map((other) => other.center)) : slot.center];
        }),
      );
      const real = runs(lane.slots.filter((slot) => !slot.via));
      const passing = lane.slots.filter((slot) => slot.via).sort((a, b) => wanted.get(a)! - wanted.get(b)! || (a.id < b.id ? -1 : 1));
      const order: Slot[] = [];
      let next = 0;
      for (const pass of passing) {
        while (next < real.length && mean(real[next].map((slot) => slot.center)) < wanted.get(pass)!) order.push(...real[next++]);
        order.push(pass);
      }
      lane.slots = [...order, ...real.slice(next).flat()];
      arrange(lane, lane.slots.map((slot) => wanted.get(slot)!), lane.slots.map((slot) => weight.get(slot)!));
    }
  }

  // A long edge runs straight through the lanes it passes: between their boxes if one line fits, else around them all.
  const chains = Map.groupBy(lanes.flatMap(({ slots }) => slots.filter(({ via }) => via)), ({ via }) => via);
  /** The stretch of the cross axis free beside every slot of a chain. */
  const beside = (chain: Slot[]): [number, number] => {
    const free = chain.map((pass) => {
      const { slots } = lanes[pass.lane];
      const [last, next] = [slots[slots.indexOf(pass) - 1], slots[slots.indexOf(pass) + 1]];
      return [last ? last.center + apart(last, pass) : -Infinity, next ? next.center - apart(pass, next) : Infinity];
    });
    return [Math.max(...free.map(([start]) => start)), Math.min(...free.map(([, end]) => end))];
  };
  for (const chain of chains.values()) {
    const [low, high] = beside(chain);
    const middle = mean(chain.map(({ center }) => center));
    if (low <= high) {
      for (const pass of chain) pass.center = Math.min(high, Math.max(low, middle));
      continue;
    }
    const others = (pass: Slot) => lanes[pass.lane].slots.filter((slot) => slot !== pass);
    const right = Math.max(...chain.flatMap((pass) => others(pass).slice(-1).map((slot) => slot.center + apart(slot, pass))));
    const left = Math.min(...chain.flatMap((pass) => others(pass).slice(0, 1).map((slot) => slot.center - apart(pass, slot))));
    const onRight = right - middle <= middle - left;
    for (const pass of chain) {
      lanes[pass.lane].slots = onRight ? [...others(pass), pass] : [pass, ...others(pass)];
      pass.center = onRight ? right : left;
    }
  }

  for (const port of ports.values()) port.at = port.slot.center;
  for (const [group, step] of steps) {
    const target = (port: Port) => mean(port.segments.map((s) => (port === s.from ? s.far : s.near).center));
    group.sort((a, b) => target(a) - target(b));
    group.forEach((port, i) => (port.at = port.slot.center + (i - (group.length - 1) / 2) * step));
  }

  // With the ports known, line the passing stretch up with an end of its edge where there is room.
  for (const chain of chains.values()) {
    const [low, high] = beside(chain);
    if (low > high) continue;
    const ends = segments.filter(({ near, far }) => chain.includes(near) !== chain.includes(far)).map((s) => (chain.includes(s.near) ? s.to : s.from).at);
    const clamp = (value: number) => Math.min(high, Math.max(low, value));
    const at = ends.toSorted((a, b) => Math.abs(clamp(a) - a) - Math.abs(clamp(b) - b))[0];
    for (const pass of chain) pass.center = clamp(at);
    for (const port of ports.values()) if (chain.includes(port.slot)) port.at = port.slot.center;
  }

  // A port with one line and its side to itself can move a little to spare the line a kink.
  for (const { from, to, loop } of segments) {
    if (loop) continue;
    for (const [port, other] of [[to, from], [from, to]]) {
      const slack = port.slot.node?.form === "decision" ? 14 : Math.min(40, port.slot.size / 2 - 24);
      const alone = !port.slot.via && port.segments.length === 1 && sides.get(`${port.slot.id}\0${port.side}`)!.length === 1;
      // Down the page, the label of a group sits to the left of the first line into it.
      const labelled = down && port.side === "start" && port.slot.lead > 0 && other.at < port.at;
      // Its label sits to its right, and has to stay in the room kept for it.
      const tall = !down && port.labelled ? Math.max(...port.segments.map((s) => labelHeight(s.edge))) : 0;
      // Across the page it sits above it.
      const upward = tall ? port.slot.room / 2 - tall - 3 : slack;
      const beyond = down && port.labelled ? port.slot.room / 2 - 14 - Math.max(...port.segments.map((s) => labelWidth(s.edge))) : slack;
      if (alone && !labelled && Math.abs(port.at - other.at) <= slack && other.at - port.at <= beyond && port.at - other.at <= upward) port.at = other.at;
    }
  }

  const gutters: Placed["gutters"] = [];
  const zones: Placed["zones"] = section.zones.map((_, zone) => ({
    first: section.lanes.findIndex((lane) => lane.zone === zone),
    last: section.lanes.findLastIndex((lane) => lane.zone === zone),
    before: 0,
    after: 0,
    low: 0,
    high: 0,
  }));
  let main = 0;
  /** Room for a frame's edge outside a lane, clear of the labels beside the lane's arrows. */
  const opens = (index: number, labels: number) => {
    let out = labels;
    const inner = groups.filter(({ lane }) => lane === index);
    if (inner.length) out += GROUP_PAD + (down ? Math.max(...inner.map(({ label }) => label.length)) * LABEL_LEADING : 0);
    for (const group of inner) group.before = out;
    const zone = zones.find(({ first }) => first === index);
    if (zone) zone.before = out += ZONE_PAD + (down ? zoneLabel(section.zones[zones.indexOf(zone)]) : 0);
    return out === labels ? 0 : out + 8 - labels;
  };
  const closes = (index: number, labels: number) => {
    let out = labels;
    const inner = groups.filter(({ lane }) => lane === index);
    if (inner.length) out += GROUP_PAD;
    for (const group of inner) group.after = out;
    const zone = zones.find(({ last }) => last === index);
    if (zone) zone.after = out += ZONE_PAD;
    return out === labels ? 0 : out + 8 - labels;
  };
  lanes.forEach((lane, index) => {
    if (index === 0) main += opens(0, 0);
    lane.main = main;
    main += lane.size;
    const within = segments.filter((segment) => segment.gutter === index);
    const here = within.filter((segment) => !segment.loop);
    const loops = within.filter((segment) => segment.loop);
    const room = (reversed: boolean) => {
      const widths = within.filter((s) => (s.reversed || s.loop) === reversed && s.edge.label && arrives(s)).map((s) => (down ? labelHeight(s.edge) + 18 : labelWidth(s.edge) + 24));
      // An arrowhead needs a level stretch behind it.
      const heads = within.some((s) => (s.reversed || s.loop) === reversed && arrives(s));
      return Math.max(heads ? 14 : 0, ...widths);
    };
    // Loops turn back inside any frame around their lane, the shorter ones first.
    const span = ({ from, to }: Segment) => Math.abs(from.at - to.at);
    loops.sort((a, b) => span(a) - span(b)).forEach((loop, i) => (loop.track = main + room(true) + 24 + i * TRACK));
    const turned = room(true) + (loops.length ? 24 + (loops.length - 1) * TRACK : 0);
    const lead = turned + closes(index, turned);
    if (index === lanes.length - 1) {
      gutters.push({ main, size: lead, bend: main, level: main });
      main += loops.length ? lead + 2 : lead;
      return;
    }
    const tail = room(false) + opens(index + 1, room(false));
    const steepest = Math.max(0, ...here.map(span));
    // Straight lines need no room to bend, only enough to be seen.
    const sweep = down ? (steepest <= 0.5 ? Math.max(20, 60 - lead - tail) : Math.min(72, 40 + steepest * 0.1)) : Math.min(80, 44 + steepest * 0.14);
    gutters.push({ main, size: lead + sweep + tail, bend: main + lead, level: main + lead + sweep });
    main += lead + sweep + tail;
  });

  const slots = lanes.flatMap((lane) => lane.slots);
  for (const zone of zones) {
    const inside = slots.filter(({ lane }) => lane >= zone.first && lane <= zone.last);
    zone.low = Math.min(...inside.map((slot) => slot.center - slot.room / 2 - slot.lead)) - ZONE_PAD;
    zone.high = Math.max(...inside.map((slot) => slot.center + slot.room / 2 + slot.trail)) + ZONE_PAD;
    if (!down) continue;
    // Lines come in from above, so the zone's label must end before the first of them.
    const label = widest(labelLines(section.zones[zones.indexOf(zone)], "bold"), TYPE.body, "bold");
    const entries = segments.filter((segment) => segment.gutter === zone.first - 1).map(({ to }) => to.at);
    zone.low = Math.min(zone.low, Math.min(...entries, zone.high) - label - 32);
  }
  const frames = down ? zones : [];
  const crossStart = Math.min(...frames.map(({ low }) => low), ...slots.map((slot) => slot.center - slot.room / 2 - slot.lead));
  const crossEnd = Math.max(...frames.map(({ high }) => high), ...slots.map((slot) => slot.center + slot.room / 2 + slot.trail));
  return { lanes, segments, links, groups, gutters, zones, main, crossStart, cross: crossEnd - crossStart };
}

/** The middle value, so that a node with an odd number of neighbours lines up with one of them. */
function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

const slotIs = (slot: Slot, node: FlowNode) => slot.node === node;

export function layoutFlow(flow: Flow, options: FlowOptions): Scene {
  const down = options.direction === "down";
  const placed = flow.sections.map((section) => place(section, options));
  const headed = flow.sections.some((section) => section.lanes.some((lane) => lane.title || lane.sub));
  const side = down && headed ? Math.max(SIDE_HEADING, ...placed.flatMap(({ lanes }) => lanes.map(({ heading }) => heading.width))) + 16 : 0;
  const content = Math.max(...placed.map((p) => (down ? p.cross + side : p.main)));
  // A word too long to break widens the page.
  const needs = (text: string, size: number, weight: Weight, room = content) => (text ? widest(wrap(text, size, weight, room), size, weight) : 0);
  const width = Math.ceil(
    Math.max(
      content,
      needs(flow.title, TYPE.title, "bold"),
      needs(flow.lead, TYPE.body, "medium"),
      ...flow.sections.map(({ title }) => needs(title, TYPE.section, "bold")),
      ...flow.legend.map(({ text }) => needs(text, TYPE.body, "medium", content - 48) + 48),
    ),
  );

  const shapes: Shape[] = [];
  let y = MARGIN;
  if (flow.title) y = setLines(shapes, wrap(flow.title, TYPE.title, "bold", width), MARGIN, y, { size: TYPE.title, leading: 34, weight: "bold", tone: "ink" });
  if (flow.lead) y = setLines(shapes, wrap(flow.lead, TYPE.body, "medium", width), MARGIN, y + 2, { size: TYPE.body, leading: 22, tone: "sub" });
  if (flow.title || flow.lead) y += 24;

  placed.forEach((section, index) => {
    const { title } = flow.sections[index];
    if (index > 0) {
      shapes.push({ type: "stroke", key: `rule${index}`, points: [[MARGIN, y], [MARGIN + width, y]], axis: "x", role: "rule", dashed: false });
      y += 22;
    }
    if (title) y = setLines(shapes, wrap(title, TYPE.section, "bold", width), MARGIN, y, { size: TYPE.section, leading: 27, weight: "bold", tone: "ink" }) + 12;

    const { lanes, zones } = section;
    const zoneTop = Math.max(0, ...flow.sections[index].zones.map(zoneLabel));
    if (zones.length > 0 && !down) y += zoneTop + ZONE_PAD - 8;
    const heading = down ? 0 : Math.max(...lanes.map((lane) => headingHeight(lane.heading)));
    const nodesTop = y + (heading ? heading + 12 : 0);
    // Sections share one width, so a shorter one spreads its lanes over it.
    const spread = !down && lanes.length > 1 ? (width - section.main) / (lanes.length - 1) : 0;
    const crossOrigin = (down ? MARGIN + side + (width - side - section.cross) / 2 : nodesTop) - section.crossStart;
    const mainAt = (value: number, lane: number) => (down ? y : MARGIN + lane * spread) + value;
    const point = (main: number, cross: number): Point => (down ? [cross + crossOrigin, main] : [main, cross + crossOrigin]);

    lanes.forEach((lane, i) => {
      const at = mainAt(lane.main, i);
      const { panel } = flow.sections[index].lanes[i];
      if (panel && down) shapes.push({ type: "panel", x: MARGIN - 10, y: at - 10, width: width + 20, height: lane.size + 20 });
      if (panel && !down) shapes.push({ type: "panel", x: at - 10, y: y - 8, width: lane.size + 20, height: nodesTop - y + section.cross + 18 });
    });

    zones.forEach(({ first, last, before, after, low, high }, i) => {
      const start = mainAt(lanes[first].main, first) - before;
      const end = mainAt(lanes[last].main + lanes[last].size, last) + after;
      const frame = down
        ? { x: side ? MARGIN - 14 : low + crossOrigin, y: start, width: side ? width + 28 : high - low, height: end - start }
        : { x: start, y: y - zoneTop - 12, width: end - start, height: nodesTop - y + section.cross + zoneTop + 32 };
      shapes.push({ type: "frame", key: `zone${index}.${i}`, ...frame });
      const { zones: labels } = flow.sections[index];
      const line = labelLines(labels[i], "bold");
      setLines(shapes, line, frame.x + 16, frame.y + 9, { size: TYPE.body, leading: LABEL_LEADING, weight: "bold", tone: "sub" });
    });

    // Over the frames, which are filled.
    lanes.forEach(({ main, size, heading }, i) => {
      const at = mainAt(main, i);
      const [x, top] = down ? [MARGIN, at + (size - headingHeight(heading)) / 2] : [at, y];
      const next = setLines(shapes, heading.title, x, top, { size: TYPE.heading, leading: HEADING_LEADING, weight: "bold", tone: "ink" });
      setLines(shapes, heading.sub, x, next, { size: TYPE.body, leading: LABEL_LEADING, tone: "sub" });
    });

    for (const { lane, label: text, first, last, before, after } of section.groups) {
      const [start, end] = [mainAt(lanes[lane].main, lane) - before, mainAt(lanes[lane].main + lanes[lane].size, lane) + after];
      const [low, high] = [first.center - first.room / 2 - first.lead, last.center + last.room / 2 + last.trail];
      const [a, b] = [point(start, low), point(end, high)];
      shapes.push({ type: "frame", key: `group${index}.${first.id}`, x: a[0], y: a[1], width: b[0] - a[0], height: b[1] - a[1] });
      setLines(shapes, text, a[0] + 16, a[1] + 9, { size: TYPE.body, leading: LABEL_LEADING, weight: "bold", tone: "sub" });
    }

    const boxOf = ({ size, depth }: Slot) => (down ? { width: size, height: depth } : { width: depth, height: size });
    /** Distance from a side of a lane to the outline of a slot's form, `cross` along that side. */
    const sink = (slot: Slot, cross: number) =>
      slot.node ? (lanes[slot.lane].size - slot.depth) / 2 + inset(slot.node.form, boxOf(slot), down ? "horizontal" : "vertical", cross - slot.center) : 0;
    for (const { edge, first, second, paired } of section.links) {
      const onward = slotIs(first, edge.from);
      const lane = lanes[first.lane];
      const offset = paired ? (onward ? -1 : 1) * 9 : 0;
      const main = mainAt(lane.main, first.lane) + lane.size / 2 + offset;
      const edgeOf = (slot: Slot) => slot.size / 2 - inset(slot.node!.form, boxOf(slot), down ? "vertical" : "horizontal", offset);
      const [low, high] = [first.center + edgeOf(first), second.center - edgeOf(second)];
      const [tail, tip] = onward ? [low, high - TIP] : [high, low + TIP];
      const [begin, stop] = [point(main, tail), point(main, tip)];
      shapes.push({ type: "stroke", key: `${edge.from.id}>${edge.to.id}`, points: [begin, stop], axis: down ? "x" : "y", role: edge.role, dashed: edge.dashed });
      shapes.push({ type: "head", key: `${edge.from.id}>${edge.to.id}`, at: stop, to: down ? (onward ? "right" : "left") : onward ? "down" : "up", role: edge.role });
      if (!edge.label) continue;
      const line = labelLines(edge.label);
      const size = widest(line, TYPE.body, "medium");
      // Centred between the boxes, or between their groups' frames when they are in different ones.
      const middle = point(main, (first.center + first.room / 2 + first.trail + second.center - second.room / 2 - second.lead) / 2);
      const before = offset <= 0;
      const [x, top] = down
        ? [middle[0] - size / 2, before ? middle[1] - labelHeight(edge) - 5 : middle[1] + 5]
        : [paired && before ? middle[0] - 11 - size : middle[0] + 11, middle[1] - labelHeight(edge) / 2];
      setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
    }

    const drawn = new Set<string>();
    for (const segment of section.segments) {
      const { edge, near, far, from, to, reversed, loop } = segment;
      const gutter = section.gutters[segment.gutter];
      const start = mainAt(gutter.main, near.lane);
      const axis = down ? "y" : "x";
      if (loop) {
        const track = mainAt(segment.track, near.lane);
        const [begin, tip] = [point(start - sink(near, from.at), from.at), point(start - sink(far, to.at) + TIP, to.at)];
        shapes.push({ type: "stroke", key: `${near.id}>${far.id}`, points: [begin, point(track, from.at), point(track, to.at), tip], axis, role: edge.role, dashed: edge.dashed });
        if (drawn.has(tip.join())) continue;
        drawn.add(tip.join());
        shapes.push({ type: "head", key: `${near.id}>${far.id}`, at: tip, to: down ? "up" : "left", role: edge.role });
        if (edge.label) {
          const line = labelLines(edge.label);
          const side = point(start, to.at);
          const [x, top] = down ? [side[0] + 11, side[1] + 14] : [side[0] + 18, side[1] - labelHeight(edge) - 3];
          setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
        }
        continue;
      }
      const end = mainAt(gutter.main + gutter.size, far.lane);
      const headAtStart = reversed && !near.via;
      const headAtEnd = !reversed && !far.via;
      const first = point(start - sink(near, from.at) + (headAtStart ? TIP : 0), from.at);
      // A passing edge runs on through the lane to the next gutter.
      const last = point(end + (far.via ? lanes[far.lane].size : 0) - (headAtEnd ? TIP : 0) + sink(far, to.at), to.at);
      const straight = Math.abs(from.at - to.at) <= 0.5;
      // Sections spread over a shared width have room to spare, and the curve takes it.
      const points = straight ? [first, last] : [first, point(mainAt(gutter.bend, near.lane), from.at), point(mainAt(gutter.level, far.lane), to.at), last];
      shapes.push({ type: "stroke", key: `${near.id}>${far.id}`, points, axis, role: edge.role, dashed: edge.dashed });
      if (!headAtStart && !headAtEnd) continue;
      const tip = headAtEnd ? last : first;
      const key = tip.join();
      if (drawn.has(key)) continue;
      drawn.add(key);
      shapes.push({ type: "head", key, at: tip, to: headAtEnd ? (down ? "down" : "right") : down ? "up" : "left", role: edge.role });
      if (!edge.label) continue;
      const line = labelLines(edge.label);
      const size = widest(line, TYPE.body, "medium");
      const side = headAtEnd ? point(end, to.at) : point(start, from.at);
      const [x, top] = down
        ? [side[0] + 11, headAtEnd ? side[1] - 14 - labelHeight(edge) : side[1] + 14]
        : [headAtEnd ? side[0] - 18 - size : side[0] + 18, side[1] - labelHeight(edge) - 3];
      setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
    }

    lanes.forEach((lane, i) => {
      for (const slot of lane.slots) {
        if (!slot.node || !slot.words) continue;
        const [x, top] = point(mainAt(lane.main, i) + (lane.size - slot.depth) / 2, slot.center - slot.size / 2);
        drawBox(shapes, slot.node, slot.words, { x, y: top, ...boxOf(slot) }, slot.noteAbove);
      }
    });
    y = (down ? y + section.main : nodesTop + section.cross) + 32;
  });

  if (flow.legend.length > 0) {
    const entries = flow.legend.map((entry) => {
      const lines = wrap(entry.text, TYPE.body, "medium", width - 48);
      return { ...entry, lines, size: widest(lines, TYPE.body, "medium") + 48 };
    });
    const row = entries.reduce((sum, { size }) => sum + size, 0) + (entries.length - 1) * 22;
    const deepest = Math.max(...entries.map(({ lines }) => lines.length)) * LABEL_LEADING;
    const inside = options.legend === "auto" ? clearing(shapes, row, deepest) : null;
    let [x, middle] = inside ? [inside[0], inside[1] + LABEL_LEADING / 2] : [MARGIN, y];
    let bottom = middle;
    entries.forEach(({ lines, size, role, dashed }, i) => {
      if (!inside && x > MARGIN && x + size > MARGIN + width) [x, middle] = [MARGIN, bottom + 22];
      shapes.push({ type: "stroke", key: `legend${i}`, points: [[x, middle], [x + 38, middle]], axis: "x", role, dashed });
      bottom = Math.max(bottom, setLines(shapes, lines, x + 48, middle - LABEL_LEADING / 2, { size: TYPE.body, leading: LABEL_LEADING, tone: "sub" }) - LABEL_LEADING / 2);
      x += size + 22;
    });
    if (!inside) y = bottom + 32;
  }
  return { width: width + MARGIN * 2, height: Math.ceil(y - 32 + MARGIN), shapes };
}

const CELL = 4;
/** Tells whether boxes and the lines between them close around a point, by filling the page from its edges. */
function enclosure(shapes: Shape[], width: number, height: number): ((x: number, y: number) => boolean) | null {
  const [columns, rows] = [Math.ceil(width / CELL) + 2, Math.ceil(height / CELL) + 2];
  const grid = new Uint8Array(columns * rows);
  /** Fill a stretch of the page, a little widened so that an arrow touches its box. */
  const wall = (left: number, right: number, top: number, bottom: number) => {
    const cell = (value: number, end: number) => Math.min(end - 2, Math.max(1, Math.floor(value / CELL) + 1));
    for (let row = cell(top - TIP, rows); row <= cell(bottom + TIP, rows); row++) grid.fill(1, row * columns + cell(left - TIP, columns), row * columns + cell(right + TIP, columns) + 1);
  };
  for (const shape of shapes) {
    if (shape.type === "box") wall(shape.x, shape.x + shape.width, shape.y, shape.y + shape.height);
    if (shape.type !== "stroke" || shape.role === "rule") continue;
    shape.points.slice(1).forEach(([x, y], i) => {
      const [px, py] = shape.points[i];
      wall(Math.min(x, px), Math.max(x, px), Math.min(y, py), Math.max(y, py));
    });
  }
  const open = [0];
  grid[0] = 2;
  for (let at = open.pop(); at !== undefined; at = open.pop()) {
    const column = at % columns;
    for (const next of [column > 0 ? at - 1 : -1, column < columns - 1 ? at + 1 : -1, at - columns, at + columns]) {
      if (next < 0 || next >= grid.length || grid[next] !== 0) continue;
      grid[next] = 2;
      open.push(next);
    }
  }
  if (!grid.includes(0)) return null;
  return (x, y) => grid[(Math.floor(y / CELL) + 1) * columns + Math.floor(x / CELL) + 1] === 0;
}

/** Where a block this size fits with room to spare inside a loop: the roomiest place, or null. */
function clearing(shapes: Shape[], width: number, height: number): Point | null {
  const ROOM = 22;
  const taken = shapes.flatMap((shape): { left: number; right: number; top: number; bottom: number }[] => {
    if (shape.type === "head") return [];
    if (shape.type === "stroke") {
      return shape.points.slice(1).map(([x, y], i) => {
        const [px, py] = shape.points[i];
        return { left: Math.min(x, px), right: Math.max(x, px), top: Math.min(y, py), bottom: Math.max(y, py) };
      });
    }
    if (shape.type === "text") {
      const wide = widest([shape.line], shape.size, shape.weight);
      const left = shape.centered ? shape.x - wide / 2 : shape.x;
      return [{ left, right: left + wide, top: shape.y - shape.size, bottom: shape.y + 4 }];
    }
    return [{ left: shape.x, right: shape.x + shape.width, top: shape.y, bottom: shape.y + shape.height }];
  });
  let best: { at: Point; room: number } | null = null;
  const [right, bottom] = [Math.max(...taken.map((t) => t.right)), Math.max(...taken.map((t) => t.bottom))];
  const inLoop = enclosure(shapes, right, bottom);
  if (!inLoop) return null;
  for (let y = ROOM; y + height < bottom; y += 2) {
    const beside = taken.filter((t) => t.top < y + height + ROOM && t.bottom > y - ROOM);
    for (let x = ROOM; x + width < right; x += 4) {
      if (!inLoop(x + width / 2, y + height / 2)) continue;
      let [before, after, above, below] = [Infinity, Infinity, Infinity, Infinity];
      for (const t of beside) {
        if (t.left < x) before = Math.min(before, x - t.right);
        else after = Math.min(after, t.left - x - width);
      }
      if (before < ROOM || after < ROOM || before === Infinity || after === Infinity) continue;
      for (const t of taken) {
        if (t.left >= x + width + ROOM || t.right <= x - ROOM) continue;
        if (t.top < y) above = Math.min(above, y - t.bottom);
        else below = Math.min(below, t.top - y - height);
      }
      if (above < ROOM || below < ROOM || above === Infinity || below === Infinity) continue;
      // Even room on both sides counts, up and down before left and right.
      const room = Math.min(above, below) * 10 + Math.min(before, after);
      if (!best || room > best.room) best = { at: [x, y], room };
    }
  }
  return best && best.at;
}

import { inset } from "../form.ts";
import { drawBox, label, type Label } from "../label.ts";
import type { Edge, Flow, FlowNode, Section } from "../parse.ts";
import { HEAD, MARGIN, mean, setLines, widest, type Point, type Scene, type Shape } from "../scene.ts";
import { wrap, type Line } from "../text.ts";
import { TYPE } from "../theme.ts";

// Lanes run along the main axis and nodes along the cross axis: "right" puts main on x, "down" puts it on y.
export type Direction = "right" | "down";
export interface FlowOptions {
  direction: Direction;
  /** Widest line of text in a box, in px. */
  measure: number;
}

const NODE_GAP = 18;
const PASS_GAP = 14;
const LINK_GAP = 44;
const GROUP_PAD = 12;
const TRACK = 12;
const LANE_PAD = 14;
const LABEL_LEADING = 18;
const HEADING_LEADING = 19;
const SIDE_HEADING = 88;
const ZONE_PAD = 16;
const ZONE_LABEL = 24;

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
interface Track {
  main: number;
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
  label: string;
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
  track: Track;
  gutter: number;
}
interface LaneBox {
  slots: Slot[];
  size: number;
  main: number;
  title: Line[];
  sub: Line[];
}
interface Placed {
  lanes: LaneBox[];
  segments: Segment[];
  links: Link[];
  groups: Group[];
  gutters: { main: number; size: number }[];
  /** Where each zone's frame starts before its first lane, and ends after its last. */
  zones: { first: number; last: number; before: number; after: number }[];
  main: number;
  crossStart: number;
  cross: number;
}

/** Move centres as little as possible from where they want to be, keeping their order and gaps (isotonic regression). */
export function settle(apart: number[], wanted: number[]): number[] {
  // apart[i] is the least distance between centres i and i + 1.
  const offsets = [0];
  apart.forEach((distance, i) => offsets.push(offsets[i] + distance));
  const blocks: { sum: number; count: number }[] = [];
  wanted.forEach((want, i) => {
    let block = { sum: want - offsets[i], count: 1 };
    for (let last = blocks.at(-1); last && last.sum / last.count > block.sum / block.count; last = blocks.at(-1)) {
      blocks.pop();
      block = { sum: last.sum + block.sum, count: last.count + block.count };
    }
    blocks.push(block);
  });
  return blocks.flatMap((block) => new Array<number>(block.count).fill(block.sum / block.count)).map((base, i) => base + offsets[i]);
}

function place(section: Section, { direction, measure }: FlowOptions): Placed {
  const down = direction === "down";
  const slotOf = new Map<FlowNode, Slot>();
  const lanes = section.lanes.map((lane, index): LaneBox => {
    const slots = lane.nodes.map((node): Slot => {
      const words = label(node, measure);
      const size = down ? Math.max(84, words.width) : words.height;
      const slot: Slot = { id: node.id, node, words, lane: index, size, room: size, depth: 0, lead: 0, trail: 0, center: 0, via: "" };
      slotOf.set(node, slot);
      return slot;
    });
    const size = Math.max(down ? 0 : 100, ...slots.map(({ words }) => (down ? words!.height : words!.width)));
    const room = down ? SIDE_HEADING : size;
    return {
      slots,
      size,
      main: 0,
      title: lane.title ? wrap(lane.title, TYPE.heading, "bold", room) : [],
      sub: lane.sub ? wrap(lane.sub, TYPE.body, "medium", room) : [],
    };
  });

  // Ports: edges of one kind share one, so a fan reads as one trunk. A labelled edge keeps its own.
  const ports = new Map<string, Port>();
  const portOf = (slot: Slot, side: Port["side"], edge: Edge, loop: string): Port => {
    const key = [slot.id, side, loop, ...(slot.via ? [] : [edge.role, edge.dashed, edge.label])].join("\0");
    let port = ports.get(key);
    if (!port) ports.set(key, (port = { slot, side, segments: [], at: 0, labelled: false }));
    return port;
  };
  const segments: Segment[] = [];
  const links: Link[] = [];
  const connect = (edge: Edge, near: Slot, far: Slot, reversed: boolean, loop = false) => {
    const to = portOf(far, loop ? "end" : "start", edge, loop ? "in" : "");
    const segment: Segment = { edge, near, far, reversed, loop, from: portOf(near, "end", edge, loop ? "out" : ""), to, track: { main: 0 }, gutter: near.lane };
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
      const pass: Slot = { id: `${via} @${lane}`, node: null, words: null, lane, size: 2, room: 2, depth: 0, lead: 0, trail: 0, center: 0, via };
      lanes[lane].slots.push(pass);
      connect(edge, last, pass, reversed);
      last = pass;
    }
    connect(edge, last, far, reversed);
  }

  const labelWidth = (edge: Edge) => (edge.label ? widest(wrap(edge.label, TYPE.body, "medium", 1e6), TYPE.body, "medium") : 0);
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
    const step = labels.length === 0 ? 14 : down ? longest + 20 : 21;
    steps.set(group, step);
    slot.size = Math.max(slot.size, (group.length - 1) * step + (labels.length && !down ? 42 : 24));
    slot.room = Math.max(slot.room, slot.size, labels.length && down ? (group.length - 1) * step + 2 * (longest + 12) : 0);
  }

  for (const { edge, paired } of links) {
    const lane = lanes[edge.from.lane];
    const long = labelWidth(edge);
    lane.size = Math.max(lane.size, down ? (long ? (paired ? 72 : 48) : 0) : 2 * (long + (paired ? 26 : 16)));
  }
  // Boxes in a lane share one depth. A diamond, and down the page a pill, would lose its shape to that.
  const own = ({ node }: Slot) => node!.form === "decision" || (down && node!.form === "pill");
  const natural = ({ words }: Slot) => (down ? words!.height : words!.width);
  for (const lane of lanes) {
    const real = lane.slots.filter((slot) => !slot.via);
    const shared = Math.max(down ? 0 : 100, ...real.filter((slot) => !own(slot)).map(natural));
    for (const slot of real) slot.depth = own(slot) ? natural(slot) : shared;
  }
  const groups: Group[] = section.lanes.flatMap((lane, index) =>
    lane.groups.map((text, group): Group => {
      const members = lane.nodes.filter((node) => node.group === group).map((node) => slotOf.get(node)!);
      const [first, last] = [members[0], members.at(-1)!];
      const long = widest(wrap(text, TYPE.body, "bold", 1e6), TYPE.body, "bold");
      // Down the page, lines reach the first box from above, so the label must end before the first of them.
      const ports = sides.get(`${first.id}\0start`) ?? [];
      const reach = ((ports.length - 1) / 2) * (steps.get(ports) ?? 0);
      first.lead = down ? Math.max(GROUP_PAD, long + 22 + Math.max(0, reach) - first.room / 2) : GROUP_PAD + LABEL_LEADING + 4;
      last.trail = GROUP_PAD;
      // Across the page, a line from the neighbour above comes in through the middle of the frame's top.
      const entered = links.some(({ second }) => second === first);
      if (!down) lanes[index].size = Math.max(lanes[index].size, entered ? 2 * (long + 10) : long + 4);
      return { lane: index, label: text, first, last, before: 0, after: 0 };
    }),
  );
  const linksBetween = (a: Slot, b: Slot) => links.filter(({ first, second }) => first === a && second === b);
  /** Least distance between the centres of two neighbours. */
  const apart = (a: Slot, b: Slot) => {
    const joined = linksBetween(a, b);
    const wide = Math.max(0, ...joined.map(({ edge }) => labelWidth(edge)));
    const gap = joined.length ? Math.max(LINK_GAP, down && wide ? wide + 32 : 0) : a.via || b.via ? PASS_GAP : NODE_GAP;
    return a.room / 2 + a.trail + gap + b.lead + b.room / 2;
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

  // Pull each slot toward its neighbours. The author's order of nodes stands; only passing edges move between them.
  for (const lane of lanes) {
    const real = lane.slots.filter((slot) => !slot.via);
    const start = -distances(real).reduce((sum, distance) => sum + distance, 0) / 2;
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
    for (const lane of forward ? lanes : lanes.toReversed()) {
      const wanted = new Map(
        lane.slots.map((slot) => {
          const both = [...(before.get(slot) ?? []), ...(after.get(slot) ?? [])];
          const near = round >= 20 ? both : ((forward ? before : after).get(slot) ?? []);
          return [slot, near.length ? mean(near.map((other) => other.center)) : slot.center];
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
      settle(distances(lane.slots), lane.slots.map((slot) => wanted.get(slot)!)).forEach((center, i) => (lane.slots[i].center = center));
    }
  }

  for (const port of ports.values()) port.at = port.slot.center;
  for (const [group, step] of steps) {
    const target = (port: Port) => mean(port.segments.map((s) => (port === s.from ? s.far : s.near).center));
    group.sort((a, b) => target(a) - target(b));
    group.forEach((port, i) => (port.at = port.slot.center + (i - (group.length - 1) / 2) * step));
  }

  // A port with one line and its side to itself can move a little to spare the line a kink.
  for (const { from, to, loop } of segments) {
    if (loop) continue;
    for (const [port, other] of [[to, from], [from, to]]) {
      const alone = !port.slot.via && port.segments.length === 1 && sides.get(`${port.slot.id}\0${port.side}`)!.length === 1;
      if (alone && Math.abs(port.at - other.at) <= 10) port.at = other.at;
    }
  }

  // Gutters: one track per bundle, in the order that crosses least.
  const gutters: Placed["gutters"] = [];
  const zones: Placed["zones"] = section.zones.map((_, zone) => ({
    first: section.lanes.findIndex((lane) => lane.zone === zone),
    last: section.lanes.findLastIndex((lane) => lane.zone === zone),
    before: 0,
    after: 0,
  }));
  let main = 0;
  /** Room for a frame's edge outside a lane, clear of the labels beside the lane's arrows. */
  const opens = (index: number, labels: number) => {
    let out = labels;
    const inner = groups.filter(({ lane }) => lane === index);
    if (inner.length) out += GROUP_PAD + (down ? LABEL_LEADING + 4 : 0);
    for (const group of inner) group.before = out;
    const zone = zones.find(({ first }) => first === index);
    if (zone) zone.before = out += ZONE_PAD + (down ? ZONE_LABEL : 0);
    return out === labels ? 0 : out + 6 - labels;
  };
  const closes = (index: number, labels: number) => {
    let out = labels;
    const inner = groups.filter(({ lane }) => lane === index);
    if (inner.length) out += GROUP_PAD;
    for (const group of inner) group.after = out;
    const zone = zones.find(({ last }) => last === index);
    if (zone) zone.after = out += ZONE_PAD;
    return out === labels ? 0 : out + 6 - labels;
  };
  lanes.forEach((lane, index) => {
    if (index === 0) main += opens(0, 0);
    lane.main = main;
    main += lane.size;
    const within = segments.filter((segment) => segment.gutter === index);
    const here = within.filter((segment) => !segment.loop);
    const loops = within.filter((segment) => segment.loop);
    const bundles = new Map<Port, Track>();
    for (const segment of here) {
      const key = segment.to.segments.length > 1 ? segment.to : segment.from;
      segment.track = bundles.get(key) ?? { main: 0 };
      bundles.set(key, segment.track);
    }
    const bends = (segment: Segment) => Math.abs(segment.from.at - segment.to.at) > 0.5;
    const tracks = orderTracks([...bundles.values()].filter((track) => here.some((s) => s.track === track && bends(s))), here);
    const room = (reversed: boolean) => {
      const widths = within.filter((s) => (s.reversed || s.loop) === reversed && s.edge.label && arrives(s)).map((s) => (down ? LABEL_LEADING : labelWidth(s.edge) + 12));
      return Math.max(0, ...widths);
    };
    // Loops turn back inside any frame around their lane, so their tracks come first.
    const returns = orderTracks(loops.map((segment) => segment.track), loops);
    returns.forEach((track, i) => (track.main = main + room(true) + 18 + i * TRACK));
    const turned = room(true) + (returns.length ? 18 + (returns.length - 1) * TRACK : 0);
    const lead = turned + closes(index, turned);
    if (index === lanes.length - 1) {
      gutters.push({ main, size: lead });
      main += Math.max(lead, returns.length ? lead + 2 : 0);
      return;
    }
    const tail = room(false) + opens(index + 1, room(false));
    const size = Math.max(down ? 38 : 48, 32 + Math.max(0, tracks.length - 1) * TRACK) + lead + tail;
    const first = main + lead + (size - lead - tail - Math.max(0, tracks.length - 1) * TRACK) / 2;
    tracks.forEach((track, i) => (track.main = first + i * TRACK));
    gutters.push({ main, size });
    main += size;
  });

  const slots = lanes.flatMap((lane) => lane.slots);
  const crossStart = Math.min(...slots.map((slot) => slot.center - slot.room / 2 - slot.lead));
  const crossEnd = Math.max(...slots.map((slot) => slot.center + slot.room / 2 + slot.trail));
  return { lanes, segments, links, groups, gutters, zones, main, crossStart, cross: crossEnd - crossStart };
}

function orderTracks(tracks: Track[], segments: Segment[]): Track[] {
  const cost = (order: Track[]) => {
    const rank = new Map(order.map((track, i) => [track, i]));
    let total = 0;
    for (const line of segments) {
      for (const wall of segments) {
        const wallRank = rank.get(wall.track);
        if (line.track === wall.track || wallRank === undefined) continue;
        const low = Math.min(wall.from.at, wall.to.at);
        const high = Math.max(wall.from.at, wall.to.at);
        const inFront = wallRank < (rank.get(line.track) ?? Infinity);
        // A loop is on the near side of its track at both ends.
        const heights = line.loop ? (inFront ? [line.from.at, line.to.at] : []) : [inFront ? line.from.at : line.to.at];
        for (const at of heights) {
          // Running along another line's corner reads as joining it, which is worse than crossing it.
          if (at > low + 1 && at < high - 1) total += 1;
          else if (at >= low - 1 && at <= high + 1) total += 3;
        }
      }
    }
    return total;
  };
  let best = tracks;
  let least = cost(best);
  for (let improved = tracks.length > 1; improved; ) {
    improved = false;
    for (let from = 0; from < tracks.length; from++) {
      for (let to = 0; to < tracks.length; to++) {
        const order = best.toSpliced(from, 1).toSpliced(to, 0, best[from]);
        const next = cost(order);
        if (next < least) [best, least, improved] = [order, next, true];
      }
    }
  }
  return best;
}

const slotIs = (slot: Slot, node: FlowNode) => slot.node === node;

export function layoutFlow(flow: Flow, options: FlowOptions): Scene {
  const down = options.direction === "down";
  const placed = flow.sections.map((section) => place(section, options));
  const headed = flow.sections.some((section) => section.zones.length > 0 || section.lanes.some((lane) => lane.title || lane.sub));
  const side = down && headed ? SIDE_HEADING + 16 : 0;
  const content = Math.max(...placed.map((p) => (down ? p.cross + side : p.main)));
  const titleWidth = widest(flow.title ? wrap(flow.title, TYPE.title, "bold", content) : [], TYPE.title, "bold");
  const width = Math.ceil(Math.max(content, titleWidth));

  const shapes: Shape[] = [];
  let y = MARGIN;
  if (flow.title) y = setLines(shapes, wrap(flow.title, TYPE.title, "bold", width), MARGIN, y, { size: TYPE.title, leading: 30, weight: "bold", tone: "ink" });
  if (flow.lead) y = setLines(shapes, wrap(flow.lead, TYPE.body, "medium", width), MARGIN, y + 2, { size: TYPE.body, leading: 21, tone: "sub" });
  if (flow.title || flow.lead) y += 18;

  placed.forEach((section, index) => {
    const { title } = flow.sections[index];
    if (index > 0) {
      shapes.push({ type: "stroke", key: `rule${index}`, points: [[MARGIN, y], [MARGIN + width, y]], role: "rule", dashed: false });
      y += 22;
    }
    if (title) y = setLines(shapes, wrap(title, TYPE.section, "bold", width), MARGIN, y, { size: TYPE.section, leading: 24, weight: "bold", tone: "ink" }) + 12;

    const { lanes, zones } = section;
    if (zones.length > 0 && !down) y += ZONE_LABEL + ZONE_PAD - 8;
    const heading = down ? 0 : Math.max(...lanes.map((lane) => lane.title.length * HEADING_LEADING + lane.sub.length * LABEL_LEADING));
    const nodesTop = y + (heading ? heading + 12 : 0);
    // Sections share one width, so a shorter one spreads its lanes over it.
    const spread = !down && lanes.length > 1 ? (width - section.main) / (lanes.length - 1) : 0;
    const crossOrigin = (down ? MARGIN + side + (width - side - section.cross) / 2 : nodesTop) - section.crossStart;
    const mainAt = (value: number, lane: number) => (down ? y : MARGIN + lane * spread) + value;
    const point = (main: number, cross: number): Point => (down ? [cross + crossOrigin, main] : [main, cross + crossOrigin]);

    lanes.forEach((lane, i) => {
      const at = mainAt(lane.main, i);
      const { panel } = flow.sections[index].lanes[i];
      const height = lane.title.length * HEADING_LEADING + lane.sub.length * LABEL_LEADING;
      if (panel && down) shapes.push({ type: "panel", x: MARGIN - 10, y: at - 10, width: width + 20, height: lane.size + 20 });
      if (panel && !down) shapes.push({ type: "panel", x: at - 10, y: y - 8, width: lane.size + 20, height: nodesTop - y + section.cross + 18 });
      const top = down ? at + (lane.size - height) / 2 : y;
      const next = setLines(shapes, lane.title, down ? MARGIN : at, top, { size: TYPE.heading, leading: HEADING_LEADING, weight: "bold", tone: "ink" });
      setLines(shapes, lane.sub, down ? MARGIN : at, next, { size: TYPE.body, leading: LABEL_LEADING, tone: "sub" });
    });

    zones.forEach(({ first, last, before, after }, i) => {
      const start = mainAt(lanes[first].main, first) - before;
      const end = mainAt(lanes[last].main + lanes[last].size, last) + after;
      const frame = down
        ? { x: MARGIN - 15, y: start, width: width + 30, height: end - start }
        : { x: start, y: y - ZONE_LABEL - 12, width: end - start, height: nodesTop - y + section.cross + ZONE_LABEL + 28 };
      shapes.push({ type: "frame", key: `zone${index}.${i}`, ...frame });
      const { zones: labels } = flow.sections[index];
      const line = wrap(labels[i], TYPE.body, "bold", 1e6);
      setLines(shapes, line, down ? MARGIN : start + 12, frame.y + 5, { size: TYPE.body, leading: LABEL_LEADING, weight: "bold", tone: "sub" });
    });

    for (const { lane, label: text, first, last, before, after } of section.groups) {
      const [start, end] = [mainAt(lanes[lane].main, lane) - before, mainAt(lanes[lane].main + lanes[lane].size, lane) + after];
      const [low, high] = [first.center - first.room / 2 - first.lead, last.center + last.room / 2 + last.trail];
      const [a, b] = [point(start, low), point(end, high)];
      shapes.push({ type: "frame", key: `group${index}.${first.id}`, x: a[0], y: a[1], width: b[0] - a[0], height: b[1] - a[1] });
      setLines(shapes, wrap(text, TYPE.body, "bold", 1e6), a[0] + 12, a[1] + 4, { size: TYPE.body, leading: LABEL_LEADING, weight: "bold", tone: "sub" });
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
      const [tail, tip] = onward ? [low, high - 1] : [high, low + 1];
      const short = onward ? tip - HEAD + 1 : tip + HEAD - 1;
      const [begin, stop, head] = [point(main, tail), point(main, short), point(main, tip)];
      shapes.push({ type: "stroke", key: `${edge.from.id}>${edge.to.id}`, points: [begin, stop], role: edge.role, dashed: edge.dashed });
      shapes.push({ type: "head", at: head, to: down ? (onward ? "right" : "left") : onward ? "down" : "up", role: edge.role });
      if (!edge.label) continue;
      const line = wrap(edge.label, TYPE.body, "medium", 1e6);
      const size = widest(line, TYPE.body, "medium");
      // Centred between the boxes, or between their groups' frames when they are in different ones.
      const middle = point(main, (first.center + first.room / 2 + first.trail + second.center - second.room / 2 - second.lead) / 2);
      const before = offset <= 0;
      const [x, top] = down
        ? [middle[0] - size / 2, before ? middle[1] - LABEL_LEADING - 4 : middle[1] + 4]
        : [paired && before ? middle[0] - 9 - size : middle[0] + 9, middle[1] - LABEL_LEADING / 2];
      setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
    }

    const drawn = new Set<string>();
    for (const segment of section.segments) {
      const { edge, near, far, from, to, reversed, loop } = segment;
      const start = mainAt(section.gutters[segment.gutter].main, near.lane);
      if (loop) {
        const track = mainAt(segment.track.main, near.lane);
        const [begin, tip] = [point(start - sink(near, from.at), from.at), point(start - sink(far, to.at) + 1, to.at)];
        const stop = point(start - sink(far, to.at) + HEAD, to.at);
        shapes.push({ type: "stroke", key: `${near.id}>${far.id}`, points: [begin, point(track, from.at), point(track, to.at), stop], role: edge.role, dashed: edge.dashed });
        shapes.push({ type: "head", at: tip, to: down ? "up" : "left", role: edge.role });
        if (edge.label) {
          const line = wrap(edge.label, TYPE.body, "medium", 1e6);
          const side = point(start, to.at);
          const [x, top] = down ? [side[0] + 9, side[1] + 11] : [side[0] + 12, side[1] - LABEL_LEADING - 2];
          setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
        }
        continue;
      }
      const end = mainAt(section.gutters[segment.gutter].main + section.gutters[segment.gutter].size, far.lane);
      const headAtStart = reversed && !near.via;
      const headAtEnd = !reversed && !far.via;
      const first = point(start - sink(near, from.at) + (headAtStart ? HEAD : 0), from.at);
      // A passing edge runs on through the lane to the next gutter.
      const last = point(end + (far.via ? lanes[far.lane].size : 0) - (headAtEnd ? HEAD : 0) + sink(far, to.at), to.at);
      const track = mainAt(segment.track.main, near.lane);
      const straight = Math.abs(from.at - to.at) <= 0.5;
      const points = straight ? [first, last] : [first, point(track, from.at), point(track, to.at), last];
      shapes.push({ type: "stroke", key: `${near.id}>${far.id}`, points, role: edge.role, dashed: edge.dashed });
      if (!headAtStart && !headAtEnd) continue;
      const tip = headAtEnd ? point(end - 1 + sink(far, to.at), to.at) : point(start + 1 - sink(near, from.at), from.at);
      const key = tip.join();
      if (drawn.has(key)) continue;
      drawn.add(key);
      shapes.push({ type: "head", at: tip, to: headAtEnd ? (down ? "down" : "right") : down ? "up" : "left", role: edge.role });
      if (!edge.label) continue;
      const line = wrap(edge.label, TYPE.body, "medium", 1e6);
      const size = widest(line, TYPE.body, "medium");
      const side = headAtEnd ? point(end, to.at) : point(start, from.at);
      const [x, top] = down
        ? [side[0] + 9, headAtEnd ? side[1] - 11 - LABEL_LEADING : side[1] + 11]
        : [headAtEnd ? side[0] - 12 - size : side[0] + 12, side[1] - LABEL_LEADING - 2];
      setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
    }

    lanes.forEach((lane, i) => {
      for (const slot of lane.slots) {
        if (!slot.node || !slot.words) continue;
        const [x, top] = point(mainAt(lane.main, i) + (lane.size - slot.depth) / 2, slot.center - slot.size / 2);
        drawBox(shapes, slot.node, slot.words, { x, y: top, ...boxOf(slot) });
      }
    });
    y = (down ? y + section.main : nodesTop + section.cross) + 28;
  });

  if (flow.legend.length > 0) {
    let x = MARGIN;
    for (const [i, { text, role, dashed }] of flow.legend.entries()) {
      const lines = wrap(text, TYPE.body, "medium", width - 32);
      const size = widest(lines, TYPE.body, "medium") + 32;
      if (x > MARGIN && x + size > MARGIN + width) {
        x = MARGIN;
        y += 22;
      }
      shapes.push({ type: "stroke", key: `legend${i}`, points: [[x, y], [x + 24, y]], role, dashed });
      const bottom = setLines(shapes, lines, x + 32, y - LABEL_LEADING / 2, { size: TYPE.body, leading: LABEL_LEADING, tone: "sub" });
      y = bottom - LABEL_LEADING / 2;
      x += size + 22;
    }
    y += 28;
  }
  return { width: width + MARGIN * 2, height: Math.ceil(y - 28 + MARGIN), shapes };
}

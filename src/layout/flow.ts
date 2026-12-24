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
/** The part of an edge that crosses one gutter, always from the lower lane to the higher. */
interface Segment {
  edge: Edge;
  near: Slot;
  far: Slot;
  reversed: boolean;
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
  gutters: { main: number; size: number }[];
  /** Where each zone's frame starts before its first lane, and ends after its last. */
  zones: { first: number; last: number; before: number; after: number }[];
  main: number;
  crossStart: number;
  cross: number;
}

/** Move centres as little as possible from where they want to be, keeping their order and gaps (isotonic regression). */
export function settle(slots: { room: number; via: string }[], wanted: number[]): number[] {
  const offsets: number[] = [];
  slots.forEach((slot, i) => {
    const before = slots[i - 1];
    offsets.push(before ? offsets[i - 1] + before.room / 2 + (before.via || slot.via ? PASS_GAP : NODE_GAP) + slot.room / 2 : 0);
  });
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
      const slot: Slot = { id: node.id, node, words, lane: index, size, room: size, center: 0, via: "" };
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
  const portOf = (slot: Slot, side: Port["side"], edge: Edge): Port => {
    const key = [slot.id, side, ...(slot.via ? [] : [edge.role, edge.dashed, edge.label])].join("\0");
    let port = ports.get(key);
    if (!port) ports.set(key, (port = { slot, side, segments: [], at: 0, labelled: false }));
    return port;
  };
  const segments: Segment[] = [];
  const connect = (edge: Edge, near: Slot, far: Slot, reversed: boolean) => {
    const segment: Segment = { edge, near, far, reversed, from: portOf(near, "end", edge), to: portOf(far, "start", edge), track: { main: 0 }, gutter: near.lane };
    segment.from.segments.push(segment);
    segment.to.segments.push(segment);
    segments.push(segment);
  };
  for (const edge of section.edges) {
    const reversed = edge.from.lane > edge.to.lane;
    const [near, far] = reversed ? [slotOf.get(edge.to)!, slotOf.get(edge.from)!] : [slotOf.get(edge.from)!, slotOf.get(edge.to)!];
    let last = near;
    for (let lane = near.lane + 1; lane < far.lane; lane++) {
      const via = [edge.from.id, edge.to.id, edge.role, edge.dashed].join(" ");
      const pass: Slot = { id: `${via} @${lane}`, node: null, words: null, lane, size: 2, room: 2, center: 0, via };
      lanes[lane].slots.push(pass);
      connect(edge, last, pass, reversed);
      last = pass;
    }
    connect(edge, last, far, reversed);
  }

  const labelWidth = (edge: Edge) => (edge.label ? widest(wrap(edge.label, TYPE.body, "medium", 1e6), TYPE.body, "medium") : 0);
  /** Whether the edge's arrowhead, and so its label, is in this segment. */
  const arrives = (segment: Segment) => (segment.reversed ? segment.near : segment.far).via === "";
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

  // Pull each slot toward its neighbours. The author's order of nodes stands; only passing edges move between them.
  for (const lane of lanes) {
    let at = 0;
    for (const slot of lane.slots) {
      slot.center = at + slot.room / 2;
      at += slot.room + NODE_GAP;
    }
    for (const slot of lane.slots) slot.center -= at / 2;
  }
  const before = new Map<Slot, Slot[]>();
  const after = new Map<Slot, Slot[]>();
  for (const { near, far } of segments) {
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
      const real = lane.slots.filter((slot) => !slot.via);
      const passing = lane.slots.filter((slot) => slot.via).sort((a, b) => wanted.get(a)! - wanted.get(b)! || (a.id < b.id ? -1 : 1));
      const order: Slot[] = [];
      let next = 0;
      for (const pass of passing) {
        while (next < real.length && real[next].center < wanted.get(pass)!) order.push(real[next++]);
        order.push(pass);
      }
      lane.slots = [...order, ...real.slice(next)];
      settle(lane.slots, lane.slots.map((slot) => wanted.get(slot)!)).forEach((center, i) => (lane.slots[i].center = center));
    }
  }

  for (const port of ports.values()) port.at = port.slot.center;
  for (const [group, step] of steps) {
    const target = (port: Port) => mean(port.segments.map((s) => (port.side === "end" ? s.far : s.near).center));
    group.sort((a, b) => target(a) - target(b));
    group.forEach((port, i) => (port.at = port.slot.center + (i - (group.length - 1) / 2) * step));
  }

  // A port with one line and its side to itself can move a little to spare the line a kink.
  for (const { from, to } of segments) {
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
    const zone = zones.find(({ first }) => first === index);
    return zone ? (zone.before = labels + ZONE_PAD + (down ? ZONE_LABEL : 0)) + 6 - labels : 0;
  };
  const closes = (index: number, labels: number) => {
    const zone = zones.find(({ last }) => last === index);
    return zone ? (zone.after = labels + ZONE_PAD) + 6 - labels : 0;
  };
  lanes.forEach((lane, index) => {
    if (index === 0) main += opens(0, 0);
    lane.main = main;
    main += lane.size;
    if (index === lanes.length - 1) {
      main += closes(index, 0);
      return;
    }
    const here = segments.filter((segment) => segment.gutter === index);
    const bundles = new Map<Port, Track>();
    for (const segment of here) {
      const key = segment.to.segments.length > 1 ? segment.to : segment.from;
      segment.track = bundles.get(key) ?? { main: 0 };
      bundles.set(key, segment.track);
    }
    const bends = (segment: Segment) => Math.abs(segment.from.at - segment.to.at) > 0.5;
    const tracks = orderTracks([...bundles.values()].filter((track) => here.some((s) => s.track === track && bends(s))), here);
    const room = (reversed: boolean) => {
      const widths = here.filter((s) => s.reversed === reversed && s.edge.label && arrives(s)).map((s) => (down ? LABEL_LEADING : labelWidth(s.edge) + 12));
      return Math.max(0, ...widths);
    };
    const lead = room(true) + closes(index, room(true));
    const tail = room(false) + opens(index + 1, room(false));
    const size = Math.max(down ? 38 : 48, 32 + Math.max(0, tracks.length - 1) * TRACK) + lead + tail;
    const first = main + lead + (size - lead - tail - Math.max(0, tracks.length - 1) * TRACK) / 2;
    tracks.forEach((track, i) => (track.main = first + i * TRACK));
    gutters.push({ main, size });
    main += size;
  });

  const slots = lanes.flatMap((lane) => lane.slots);
  const crossStart = Math.min(...slots.map((slot) => slot.center - slot.room / 2));
  const crossEnd = Math.max(...slots.map((slot) => slot.center + slot.room / 2));
  return { lanes, segments, gutters, zones, main, crossStart, cross: crossEnd - crossStart };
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
        const at = wallRank < (rank.get(line.track) ?? Infinity) ? line.from.at : line.to.at;
        // Running along another line's corner reads as joining it, which is worse than crossing it.
        if (at > low + 1 && at < high - 1) total += 1;
        else if (at >= low - 1 && at <= high + 1) total += 3;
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

    const drawn = new Set<string>();
    for (const segment of section.segments) {
      const { edge, near, far, from, to, reversed } = segment;
      const start = mainAt(section.gutters[segment.gutter].main, near.lane);
      const end = mainAt(section.gutters[segment.gutter].main + section.gutters[segment.gutter].size, far.lane);
      const headAtStart = reversed && !near.via;
      const headAtEnd = !reversed && !far.via;
      const first = point(start + (headAtStart ? HEAD : 0), from.at);
      // A passing edge runs on through the lane to the next gutter.
      const last = point(end + (far.via ? lanes[far.lane].size : 0) - (headAtEnd ? HEAD : 0), to.at);
      const track = mainAt(segment.track.main, near.lane);
      const straight = Math.abs(from.at - to.at) <= 0.5;
      const points = straight ? [first, last] : [first, point(track, from.at), point(track, to.at), last];
      shapes.push({ type: "stroke", key: `${near.id}>${far.id}`, points, role: edge.role, dashed: edge.dashed });
      if (!headAtStart && !headAtEnd) continue;
      const tip = headAtEnd ? point(end - 1, to.at) : point(start + 1, from.at);
      const key = tip.join();
      if (drawn.has(key)) continue;
      drawn.add(key);
      shapes.push({ type: "head", at: tip, to: headAtEnd ? (down ? "down" : "right") : down ? "up" : "left", role: edge.role });
      if (!edge.label) continue;
      const line = wrap(edge.label, TYPE.body, "medium", 1e6);
      const size = widest(line, TYPE.body, "medium");
      const [x, top] = down
        ? [tip[0] + 9, headAtEnd ? tip[1] - 10 - LABEL_LEADING : tip[1] + 10]
        : [headAtEnd ? tip[0] - 11 - size : tip[0] + 11, tip[1] - LABEL_LEADING - 2];
      setLines(shapes, line, x, top, { size: TYPE.body, leading: LABEL_LEADING, tone: edge.role === "base" ? "sub" : edge.role });
    }

    lanes.forEach((lane, i) => {
      for (const { node, words, center, size } of lane.slots) {
        if (!node || !words) continue;
        const [x, top] = point(mainAt(lane.main, i), center - size / 2);
        drawBox(shapes, node, words, down ? { x, y: top, width: size, height: lane.size } : { x, y: top, width: lane.size, height: size });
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

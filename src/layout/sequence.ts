import { drawBox, label } from "../label.ts";
import type { Sequence } from "../parse.ts";
import { MARGIN, TIP, setLines, widest, type Point, type Scene, type Shape } from "../scene.ts";
import { wrap } from "../text.ts";
import { TYPE } from "../theme.ts";

const LEADING = 21;
const LOOP = 30;
/** From an actor's line to the frame of a case around it. */
const CASE_PAD = 22;

export function layoutSequence(diagram: Sequence, { measure }: { measure: number }): Scene {
  const actors = diagram.actors.map((actor) => ({ actor, words: label(actor, measure * 0.8), x: 0 }));
  const messages = diagram.messages.map((message) => {
    const lines = wrap(message.text, TYPE.body, "medium", measure * 1.4);
    return { ...message, lines, size: widest(lines, TYPE.body, "medium"), low: Math.min(message.from, message.to), high: Math.max(message.from, message.to) };
  });

  // Space between neighbours: room for their boxes, then for each message, shortest reach first.
  const gaps = actors.map(({ words }, i) => (i === 0 ? words.width / 2 : (actors[i - 1].words.width + words.width) / 2 + 32));
  for (const { low, high, size } of messages.toSorted((a, b) => a.high - a.low - (b.high - b.low))) {
    if (low === high) {
      if (low + 1 < gaps.length) gaps[low + 1] = Math.max(gaps[low + 1], size + LOOP + 22);
      continue;
    }
    const span = gaps.slice(low + 1, high + 1).reduce((sum, gap) => sum + gap, 0);
    const short = Math.max(0, size + 30 - span) / (high - low);
    for (let i = low + 1; i <= high; i++) gaps[i] += short;
  }
  let x = MARGIN;
  actors.forEach((actor, i) => (actor.x = x += gaps[i]));
  const loops = messages.filter(({ low, high }) => low === high && low === actors.length - 1).map(({ size }) => size + LOOP + 10);
  const content = x - MARGIN + Math.max(actors.at(-1)!.words.width / 2, ...loops);
  // Cases that follow each other are framed to one width.
  const frames = diagram.cases.map((text, index) => {
    const own = messages.filter(({ when }) => when === index);
    const lines = wrap(text, TYPE.body, "bold", measure * 1.4);
    const left = Math.min(...own.map(({ low }) => actors[low].x)) - CASE_PAD;
    const reach = own.map(({ low, high, size }) => (low === high ? actors[low].x + LOOP + 8 + size : actors[high].x) + CASE_PAD);
    return { lines, left, right: Math.max(left + widest(lines, TYPE.body, "bold") + 32, ...reach), first: messages.indexOf(own[0]), last: messages.indexOf(own.at(-1)!), top: 0 };
  });
  frames.forEach((frame, i) => {
    const before = frames[i - 1];
    if (!before || before.last + 1 !== frame.first) return;
    const together = frames.slice(frames.findLastIndex((other, j) => j <= i && (j === 0 || frames[j - 1].last + 1 !== other.first)), i + 1);
    const [left, right] = [Math.min(...together.map((other) => other.left)), Math.max(...together.map((other) => other.right))];
    for (const other of together) [other.left, other.right] = [left, right];
  });
  const width = Math.ceil(
    Math.max(content, ...frames.map(({ right }) => right - MARGIN), widest(wrap(diagram.title, TYPE.title, "bold", content), TYPE.title, "bold"), widest(wrap(diagram.lead, TYPE.body, "medium", content), TYPE.body, "medium")),
  );

  const shapes: Shape[] = [];
  let y = MARGIN;
  if (diagram.title) y = setLines(shapes, wrap(diagram.title, TYPE.title, "bold", width), MARGIN, y, { size: TYPE.title, leading: 34, weight: "bold", tone: "ink" });
  if (diagram.lead) y = setLines(shapes, wrap(diagram.lead, TYPE.body, "medium", width), MARGIN, y + 2, { size: TYPE.body, leading: 22, tone: "sub" });
  if (diagram.title || diagram.lead) y += 18;

  const top = y;
  const boxHeight = Math.max(...actors.map(({ words }) => words.height));
  y += boxHeight + 10;
  const body: Shape[] = [];
  /** Where words sit, so the lifelines can stop on either side of them. */
  const words: { left: number; right: number; top: number; bottom: number }[] = [];
  messages.forEach(({ from, to, lines, size, role, dashed, when }, i) => {
    const frame = frames[when];
    if (frame?.first === i) {
      frame.top = y += 14;
      const label = { left: frame.left + 14, right: frame.left + 14 + widest(frame.lines, TYPE.body, "bold"), top: y + 8 };
      y = setLines(body, frame.lines, label.left, label.top, { size: TYPE.body, leading: LEADING, weight: "bold", tone: "sub" });
      words.push({ ...label, bottom: y });
    }
    draw({ from, to, lines, size, role, dashed }, i);
    if (frame?.last === i) {
      y += 14;
      shapes.push({ type: "frame", key: `case${when}`, x: frame.left, y: frame.top, width: frame.right - frame.left, height: y - frame.top });
    }
  });
  function draw({ from, to, lines, size, role, dashed }: Pick<(typeof messages)[number], "from" | "to" | "lines" | "size" | "role" | "dashed">, i: number) {
    const tone = role === "mute" || role === "base" ? "ink" : role;
    const a = actors[from].x;
    const b = actors[to].x;
    y += 14;
    if (from === to) {
      const height = Math.max(18, lines.length * LEADING);
      const left = a + LOOP + 8;
      setLines(body, lines, left, y, { size: TYPE.body, leading: LEADING, tone });
      words.push({ left, right: left + size, top: y, bottom: y + lines.length * LEADING });
      const [start, end] = [y + height / 2 - 8, y + height / 2 + 8];
      const points: Point[] = [[a, start], [a + LOOP, start], [a + LOOP, end], [a + TIP, end]];
      body.push({ type: "stroke", key: `message${i}`, points, axis: "x", role, dashed }, { type: "head", key: `message${i}`, at: [a + TIP, end], to: "left", role });
      y += height + 6;
      return;
    }
    const middle = (a + b) / 2;
    const below = setLines(body, lines, middle, y, { size: TYPE.body, leading: LEADING, tone, centered: true });
    words.push({ left: middle - size / 2, right: middle + size / 2, top: y, bottom: below });
    y = below + 6;
    const forward = b > a ? 1 : -1;
    body.push(
      { type: "stroke", key: `message${i}`, points: [[a, y], [b - TIP * forward, y]], axis: "x", role, dashed },
      { type: "head", key: `message${i}`, at: [b - TIP * forward, y], to: forward > 0 ? "right" : "left", role },
    );
    y += 6;
  }
  const bottom = y + 14;

  for (const { actor, words: text, x: at } of actors) {
    const breaks = words.filter(({ left, right }) => left - 4 < at && at < right + 4);
    let start = top + boxHeight;
    for (const gap of [...breaks, { top: bottom, bottom }]) {
      if (gap.top - start > 1) shapes.push({ type: "stroke", key: `${actor.id}|${Math.round(start)}`, points: [[at, start], [at, gap.top]], axis: "y", role: "rule", dashed: false });
      start = gap.bottom;
    }
    drawBox(shapes, actor, text, { x: at - text.width / 2, y: top, width: text.width, height: boxHeight });
  }
  shapes.push(...body);
  return { width: width + MARGIN * 2, height: Math.ceil(bottom + MARGIN), shapes };
}

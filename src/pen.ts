import { BLUNT, CAP, FIGURE } from "./form.ts";
import type { Form } from "./parse.ts";
import type { Point } from "./scene.ts";
import type { Style } from "./theme.ts";

const RADIUS = 14;
/** Radius of the corners a line turns. */
const TURN = 18;
/** Reach in px of the first and second pass along a line and around a box, and of the corners. */
const HAND = {
  sketch: { line: [1.2, 0.8], box: [2.2, 1.4], corner: 2.4 },
  rough: { line: [2.4, 2.2], box: [4.2, 3.6], corner: 5 },
};
const round = (value: number) => Number(value.toFixed(1));
const at = ([x, y]: Point) => `${round(x)} ${round(y)}`;

/** Random numbers that depend only on the key, so an edit redraws only the shapes it touches. */
function random(key: string): () => number {
  let state = 2166136261;
  for (const char of key) state = Math.imul(state ^ char.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Draw = (from: Point, to: Point) => string;
const straight: Draw = (_, to) => `L${at(to)}`;

/**
 * One stroke of a pen: it wanders between its ends and still meets them, so corners stay closed.
 * Long lines wander less for their length, as a steady hand does. `loose` is the reach in px.
 */
function byHand(key: string, loose: number): Draw {
  const next = random(key);
  return ([x, y], [X, Y]) => {
    const length = Math.hypot(X - x, Y - y);
    const steady = Math.min(1, Math.max(0.5, 1.23 - length / 600));
    const reach = Math.min(loose, length / 10) * steady;
    const off = () => (next() - 0.5) * 2 * reach;
    const early = 0.2 + next() * 0.2;
    const via = (part: number): Point => [x + (X - x) * part + off(), y + (Y - y) * part + off()];
    return `C${at(via(early))} ${at(via(early * 2))} ${at([X, Y])}`;
  };
}

/** The control points of a step on both axes: it leaves and arrives level with `axis`. */
export function bend([x, y]: Point, [X, Y]: Point, axis: "x" | "y"): [Point, Point] {
  const reach = 0.46;
  return axis === "x"
    ? [[x + (X - x) * reach, y], [X - (X - x) * reach, Y]]
    : [[x, y + (Y - y) * reach], [X, Y - (Y - y) * reach]];
}

/** A line through points: corners are rounded, and steps on both axes are S-curves. */
export function trace(points: Point[], axis: "x" | "y", key: string, style: Style, dashed: boolean): string {
  if (style === "clean") return once(points, axis, straight, () => 0);
  const next = random(`${key} curve`);
  const { line } = HAND[style];
  const first = once(points, axis, byHand(key, line[0]), () => (next() - 0.5) * 3);
  // Two passes would fill in the gaps of a dashed line.
  return dashed ? first : first + once(points, axis, byHand(`${key} again`, line[1]), () => (next() - 0.5) * 3);
}

function once(points: Point[], axis: "x" | "y", draw: Draw, off: () => number): string {
  const slanted = (a: Point, b: Point) => Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5;
  let path = `M${at(points[0])}`;
  let from = points[0];
  points.slice(1).forEach((corner, i) => {
    const before = points[i];
    const next = points[i + 2];
    if (slanted(before, corner)) {
      const [a, b] = bend(before, corner, axis);
      path += `C${at([a[0] + off(), a[1] + off()])} ${at([b[0] + off(), b[1] + off()])} ${at(corner)}`;
      from = corner;
      return;
    }
    const turns = next && !slanted(corner, next) && Math.abs(before[0] - next[0]) > 0.5 && Math.abs(before[1] - next[1]) > 0.5;
    if (!turns) {
      path += draw(from, corner);
      from = corner;
      return;
    }
    const length = (other: Point) => Math.hypot(other[0] - corner[0], other[1] - corner[1]);
    const radius = Math.min(TURN, length(before) / 2, length(next) / 2);
    const toward = (other: Point): Point => {
      const part = radius / length(other);
      return [corner[0] + (other[0] - corner[0]) * part, corner[1] + (other[1] - corner[1]) * part];
    };
    const [enter, leave] = [toward(before), toward(next)];
    path += `${draw(from, enter)}Q${at(corner)} ${at(leave)}`;
    from = leave;
  });
  return path;
}

/** An open arrowhead: two strokes that meet at the tip. */
export function head(tip: Point, to: "left" | "right" | "up" | "down", key: string, style: Style): string {
  const next = random(`${key} head`);
  const off = () => (style === "clean" ? 0 : (next() - 0.5) * 1.6);
  const wing = (side: number): Point => {
    const [back, out] = [11 + off(), side * (5.5 + off() / 2)];
    const turned: Record<typeof to, Point> = { right: [-back, out], left: [back, out], down: [out, -back], up: [out, back] };
    return [tip[0] + turned[to][0], tip[1] + turned[to][1]];
  };
  const [a, b] = [wing(-1), wing(1)];
  // Each stroke bends a little toward the shaft, as a quick pen does.
  const pull = (from: Point): Point => [(from[0] * 0.45 + tip[0] * 0.55) + (["up", "down"].includes(to) ? (tip[0] - from[0]) * 0.12 : 0), (from[1] * 0.45 + tip[1] * 0.55) + (["left", "right"].includes(to) ? (tip[1] - from[1]) * 0.12 : 0)];
  return `M${at(a)}Q${at(pull(a))} ${at(tip)}Q${at(pull(b))} ${at(b)}`;
}

/** Straight sides joined by curves, each corner given as where it starts, its control point, and where it ends. */
function rounded(corners: [Point, Point, Point][], draw: Draw, off: () => number): string {
  let from = corners.at(-1)![2];
  let path = `M${at(from)}`;
  for (const [enter, corner, leave] of corners) {
    path += `${draw(from, enter)}Q${at([corner[0] + off(), corner[1] + off()])} ${at(leave)}`;
    from = leave;
  }
  return path;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  form: Form;
}

function outline({ x, y, width, height, form }: Box, draw: Draw, off: () => number = () => 0): string {
  const [right, bottom] = [x + width, y + height];
  if (form === "store") {
    // Two half ellipses as cubic curves (4/3 of the height reaches the crown).
    const curve = (4 / 3) * CAP;
    const cap = (from: Point, to: Point, by: number) => `C${at([from[0], from[1] + by])} ${at([to[0], to[1] + by])} ${at(to)}`;
    const [topLeft, topRight, bottomLeft, bottomRight]: Point[] = [[x, y + CAP], [right, y + CAP], [x, bottom - CAP], [right, bottom - CAP]];
    return `M${at(topLeft)}${cap(topLeft, topRight, -curve)}${draw(topRight, bottomRight)}${cap(bottomRight, bottomLeft, curve)}${draw(bottomLeft, topLeft)}`;
  }
  if (form === "decision") {
    const [cx, cy] = [x + width / 2, y + height / 2];
    const tips: Point[] = [[cx, y], [right, cy], [cx, bottom], [x, cy]];
    const between = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * BLUNT, a[1] + (b[1] - a[1]) * BLUNT];
    return rounded(tips.map((tip, i) => [between(tip, tips[(i + 3) % 4]), tip, between(tip, tips[(i + 1) % 4])]), draw, off);
  }
  if (form === "pill") {
    const r = Math.min(width, height) / 2;
    // Quarter circles as cubic curves, which a hand can wander along.
    const k = 0.5523 * r;
    const quarter = (from: Point, via: Point, to: Point) => {
      const pull = (end: Point): Point => [end[0] + Math.sign(via[0] - end[0]) * k + off(), end[1] + Math.sign(via[1] - end[1]) * k + off()];
      return `C${at(pull(from))} ${at(pull(to))} ${at(to)}`;
    };
    const [left, top]: Point[] = [[x, y + r], [x + r, y]];
    const [topEnd, rightStart, rightEnd]: Point[] = [[right - r, y], [right, y + r], [right, bottom - r]];
    const [bottomStart, bottomEnd, leftStart]: Point[] = [[right - r, bottom], [x + r, bottom], [x, bottom - r]];
    const side = (from: Point, to: Point) => (Math.hypot(to[0] - from[0], to[1] - from[1]) > 0.5 ? draw(from, to) : "");
    return (
      `M${at(top)}${side(top, topEnd)}${quarter(topEnd, [right, y], rightStart)}${side(rightStart, rightEnd)}${quarter(rightEnd, [right, bottom], bottomStart)}` +
      `${side(bottomStart, bottomEnd)}${quarter(bottomEnd, [x, bottom], leftStart)}${side(leftStart, left)}${quarter(left, [x, y], top)}`
    );
  }
  const r = Math.min(RADIUS, height / 3);
  return rounded(
    [
      [[right - r, y], [right, y], [right, y + r]],
      [[right, bottom - r], [right, bottom], [right - r, bottom]],
      [[x + r, bottom], [x, bottom], [x, bottom - r]],
      [[x, y + r], [x, y], [x + r, y]],
    ],
    draw,
    off,
  );
}

/** Lines drawn on top of the outline: the lid of a store, and a person's head and shoulders. */
function details({ x, y, width, form }: Box): string {
  if (form === "store") {
    const curve = y + CAP + (4 / 3) * CAP;
    return `M${at([x, y + CAP])}C${at([x, curve])} ${at([x + width, curve])} ${at([x + width, y + CAP])}`;
  }
  if (form === "person") {
    const [cx, top] = [x + width / 2, y + 10];
    const r = 5;
    return `M${at([cx - r, top + r])}a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 ${-r * 2} 0M${at([cx - 10, y + FIGURE + 4])}c0 -11 20 -11 20 0`;
  }
  return "";
}

/** The fill and the line of a box. A solid hand-drawn one is gone over twice. */
export function box(shape: Box, key: string, style: Style, dashed: boolean): { fill: string; line: string } {
  const fill = `${outline(shape, straight)}Z`;
  const extra = details(shape);
  if (style === "clean") return { fill, line: fill + extra };
  const next = random(`${key} corners`);
  const { box: reach, corner } = HAND[style];
  const off = () => (next() - 0.5) * corner;
  const first = outline(shape, byHand(key, reach[0]), off) + extra;
  return { fill, line: dashed ? first : first + outline(shape, byHand(`${key} again`, reach[1]), off) };
}

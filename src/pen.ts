import { CAP, FIGURE } from "./form.ts";
import type { Form } from "./parse.ts";
import type { Point } from "./scene.ts";
import type { Style } from "./theme.ts";

const RADIUS = 8;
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

/** Lines bow slightly, more when long; `overshoot` lets their ends miss a little. */
function byHand(key: string, overshoot: number): Draw {
  const next = random(key);
  const off = (size: number) => (next() - 0.5) * 2 * size;
  return ([x, y], [X, Y]) => {
    const bow = Math.min(1.5, Math.hypot(X - x, Y - y) / 60);
    const via = (part: number): Point => [x + (X - x) * part + off(bow), y + (Y - y) * part + off(bow)];
    return `C${at(via(0.3))} ${at(via(0.7))} ${at([X + off(overshoot), Y + off(overshoot)])}`;
  };
}

/** A polyline with rounded corners. */
export function polyline(points: Point[], key: string, style: Style): string {
  const draw = style === "sketch" ? byHand(key, 0) : straight;
  let path = `M${at(points[0])}`;
  let from = points[0];
  points.slice(1).forEach((corner, i) => {
    const next = points[i + 2];
    if (!next) {
      path += draw(from, corner);
      return;
    }
    const toward = (other: Point, length: number): Point => {
      const distance = Math.hypot(other[0] - corner[0], other[1] - corner[1]);
      return [corner[0] + ((other[0] - corner[0]) / distance) * length, corner[1] + ((other[1] - corner[1]) / distance) * length];
    };
    const reach = (other: Point) => Math.hypot(other[0] - corner[0], other[1] - corner[1]) / 2;
    const radius = Math.min(RADIUS, reach(points[i]), reach(next));
    const [enter, leave] = [toward(points[i], radius), toward(next, radius)];
    path += `${draw(from, enter)}Q${at(corner)} ${at(leave)}`;
    from = leave;
  });
  return path;
}

/** Straight sides joined by curves, each corner given as where it starts, its control point, and where it ends. */
function rounded(corners: [Point, Point, Point][], draw: Draw): string {
  let from = corners.at(-1)![2];
  let path = `M${at(from)}`;
  for (const [enter, corner, leave] of corners) {
    path += `${draw(from, enter)}Q${at(corner)} ${at(leave)}`;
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

function outline({ x, y, width, height, form }: Box, draw: Draw): string {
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
    const near = 0.05;
    const between = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * near, a[1] + (b[1] - a[1]) * near];
    return rounded(tips.map((tip, i) => [between(tip, tips[(i + 3) % 4]), tip, between(tip, tips[(i + 1) % 4])]), draw);
  }
  if (form === "pill") {
    const r = Math.min(width, height) / 2;
    const arc = (to: Point) => `A${round(r)} ${round(r)} 0 0 1 ${at(to)}`;
    if (width >= height) return `M${at([x + r, y])}${draw([x + r, y], [right - r, y])}${arc([right - r, bottom])}${draw([right - r, bottom], [x + r, bottom])}${arc([x + r, y])}`;
    return `M${at([right, y + r])}${draw([right, y + r], [right, bottom - r])}${arc([x, bottom - r])}${draw([x, bottom - r], [x, y + r])}${arc([right, y + r])}`;
  }
  const r = RADIUS;
  return rounded(
    [
      [[right - r, y], [right, y], [right, y + r]],
      [[right, bottom - r], [right, bottom], [right - r, bottom]],
      [[x + r, bottom], [x, bottom], [x, bottom - r]],
      [[x, y + r], [x, y], [x + r, y]],
    ],
    draw,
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
  const once = outline(shape, byHand(key, 0.4)) + extra;
  return { fill, line: dashed ? once : once + outline(shape, byHand(`${key} again`, 0.8)) };
}

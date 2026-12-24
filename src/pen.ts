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

function outline(x: number, y: number, width: number, height: number, draw: Draw): string {
  const [right, bottom, r] = [x + width, y + height, RADIUS];
  const corners: [Point, Point, Point][] = [
    [[right - r, y], [right, y], [right, y + r]],
    [[right, bottom - r], [right, bottom], [right - r, bottom]],
    [[x + r, bottom], [x, bottom], [x, bottom - r]],
    [[x, y + r], [x, y], [x + r, y]],
  ];
  let from: Point = [x + r, y];
  let path = `M${at(from)}`;
  for (const [enter, corner, leave] of corners) {
    path += `${draw(from, enter)}Q${at(corner)} ${at(leave)}`;
    from = leave;
  }
  return path;
}

/** The fill and the line of a rounded box. A solid hand-drawn box is gone over twice. */
export function box(x: number, y: number, width: number, height: number, key: string, style: Style, dashed: boolean): { fill: string; line: string } {
  const fill = `${outline(x, y, width, height, straight)}Z`;
  if (style === "clean") return { fill, line: fill };
  const once = outline(x, y, width, height, byHand(key, 0.4));
  return { fill, line: dashed ? once : once + outline(x, y, width, height, byHand(`${key} again`, 0.8)) };
}

import type { Form } from "./parse.ts";
import type { Role } from "./theme.ts";
import { widthOf, type Line, type Weight } from "./text.ts";

/**
 * What a layout produces and the renderer draws. Coordinates are CSS px, y down.
 * A step of a stroke that moves on both axes is an S-curve, level with `axis` at both ends.
 */
export type Tone = Role | "ink" | "sub";
export type Point = readonly [x: number, y: number];
export type Shape =
  | { type: "text"; line: Line; x: number; y: number; size: number; weight: Weight; tone: Tone; centered: boolean }
  | { type: "box"; form: Form; key: string; x: number; y: number; width: number; height: number; role: Role; dashed: boolean }
  | { type: "panel"; x: number; y: number; width: number; height: number }
  | { type: "frame"; key: string; x: number; y: number; width: number; height: number }
  | { type: "stroke"; key: string; points: Point[]; axis: "x" | "y"; role: Role | "rule"; dashed: boolean }
  | { type: "head"; key: string; at: Point; to: "left" | "right" | "down" | "up"; role: Role };

export interface Scene {
  width: number;
  height: number;
  shapes: Shape[];
}

export const MARGIN = 20;
/** How far an arrow stops short of the shape it points at. */
export const TIP = 3;

/** Set lines downward from `top`; returns the y below them. */
export function setLines(
  shapes: Shape[],
  lines: Line[],
  x: number,
  top: number,
  options: { size: number; leading: number; weight?: Weight; tone: Tone; centered?: boolean },
): number {
  const { size, leading, weight = "medium", tone, centered = false } = options;
  lines.forEach((line, i) => {
    // 0.36 em centres a line of kanji and kana on the middle of its leading.
    const y = top + i * leading + leading / 2 + size * 0.36;
    shapes.push({ type: "text", line, x, y, size, weight, tone, centered });
  });
  return top + lines.length * leading;
}

export const widest = (lines: Line[], size: number, weight: Weight): number => Math.max(0, ...lines.map((line) => widthOf(line, size, weight)));
export const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

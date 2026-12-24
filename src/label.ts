import type { Item } from "./parse.ts";
import { setLines, widest, type Shape } from "./scene.ts";
import { wrap, type Line } from "./text.ts";
import { TYPE } from "./theme.ts";

const TITLE_LEADING = 21;
const SUB_LEADING = 18;
const GAP = 3;
const PAD_X = 14;
const PAD_Y = 10;

/** The words inside a box: a bold title over an optional explanation. */
export interface Label {
  title: Line[];
  sub: Line[];
  width: number;
  height: number;
}

export function label(item: Item, max: number): Label {
  const title = wrap(item.title, TYPE.label, "bold", max);
  const sub = item.sub ? wrap(item.sub, TYPE.body, "medium", max) : [];
  return {
    title,
    sub,
    width: Math.ceil(Math.max(widest(title, TYPE.label, "bold"), widest(sub, TYPE.body, "medium"))) + PAD_X * 2,
    height: PAD_Y * 2 + title.length * TITLE_LEADING + (sub.length ? GAP + sub.length * SUB_LEADING : 0),
  };
}

export function drawBox(shapes: Shape[], item: Item, words: Label, box: { x: number; y: number; width: number; height: number }): void {
  shapes.push({ type: "box", key: item.id, ...box, role: item.role, dashed: item.dashed });
  const middle = box.x + box.width / 2;
  const top = box.y + (box.height - words.height) / 2 + PAD_Y;
  const next = setLines(shapes, words.title, middle, top, { size: TYPE.label, leading: TITLE_LEADING, weight: "bold", tone: item.role === "base" ? "ink" : item.role, centered: true });
  setLines(shapes, words.sub, middle, next + GAP, { size: TYPE.body, leading: SUB_LEADING, tone: "sub", centered: true });
}

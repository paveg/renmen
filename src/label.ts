import { around, CAP, FIGURE } from "./form.ts";
import type { Item } from "./parse.ts";
import { setLines, widest, type Shape } from "./scene.ts";
import { wrap, type Line } from "./text.ts";
import { TYPE } from "./theme.ts";

const TITLE_LEADING = 24;
const SUB_LEADING = 20;
const GAP = 3;
const PAD_X = 20;
const PAD_Y = 14;

/** The words inside a box: a bold title over an optional explanation. */
export interface Label {
  title: Line[];
  sub: Line[];
  /** The box its form needs, and the height of the words in it with their padding. */
  width: number;
  height: number;
  inner: number;
  /** Width of the longest line. */
  text: number;
  /** An explanation of three lines or more reads as a paragraph, so it is set from the left. */
  centered: boolean;
}

export function label(item: Item, max: number): Label {
  const explain = (measure: number) => (item.sub ? wrap(item.sub, TYPE.body, "medium", measure) : []);
  const long = item.form === "box" && explain(max).length > 2;
  const measure = long ? Math.max(max, 230) : max;
  const title = wrap(item.title, TYPE.label, "bold", measure);
  const sub = explain(measure);
  const text = Math.ceil(Math.max(widest(title, TYPE.label, "bold"), widest(sub, TYPE.body, "medium")));
  const width = text + PAD_X * 2;
  const inner = PAD_Y * 2 + title.length * TITLE_LEADING + (sub.length ? GAP + sub.length * SUB_LEADING : 0);
  return {
    title,
    sub,
    ...around(item.form, width, inner),
    inner,
    text,
    centered: !long,
  };
}

export function drawBox(shapes: Shape[], item: Item, words: Label, box: { x: number; y: number; width: number; height: number }): void {
  shapes.push({ type: "box", form: item.form, key: item.id, ...box, role: item.role, dashed: item.dashed });
  const { centered } = words;
  const x = centered ? box.x + box.width / 2 : box.x + PAD_X;
  const shift = item.form === "person" ? FIGURE / 2 : item.form === "store" ? CAP / 2 : 0;
  const top = box.y + (box.height - words.inner) / 2 + shift + PAD_Y;
  const next = setLines(shapes, words.title, x, top, { size: TYPE.label, leading: TITLE_LEADING, weight: "bold", tone: item.role === "base" ? "ink" : item.role, centered });
  setLines(shapes, words.sub, x, next + GAP, { size: TYPE.body, leading: SUB_LEADING, tone: "sub", centered });
}

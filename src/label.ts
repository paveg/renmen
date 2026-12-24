import { around, CAP, FIGURE } from "./form.ts";
import type { Item } from "./parse.ts";
import { setLines, widest, type Shape } from "./scene.ts";
import { wrap, type Line } from "./text.ts";
import { TYPE } from "./theme.ts";

const TITLE_LEADING = 25;
const SUB_LEADING = 21;
const GAP = 1;
const PAD_X = 18;
const PAD_Y = 13;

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
  /** Its note, when that is set outside the box. */
  note: Line[];
}

const NOTE_GAP = 9;
/** Room that a note takes above or below its box. */
export const noteRoom = ({ note }: Label): number => (note.length ? note.length * SUB_LEADING + NOTE_GAP : 0);

/** `outside` says whether there is room for the note beside the box; without it the note joins the explanation. */
export function label(item: Item, max: number, outside = false): Label {
  const inside = [item.sub, outside ? "" : item.note].filter(Boolean).join("\\n");
  const note = outside && item.note ? wrap(item.note, TYPE.body, "medium", max) : [];
  const explain = (measure: number) => (inside ? wrap(inside, TYPE.body, "medium", measure) : []);
  const long = item.form === "box" && explain(max).length > 2;
  const measure = long ? Math.max(max, 290) : max;
  const title = wrap(item.title, TYPE.label, "bold", measure);
  const sub = explain(measure);
  const text = Math.ceil(Math.max(widest(title, TYPE.label, "bold"), widest(sub, TYPE.body, "medium")));
  const width = text + PAD_X * 2;
  const inner = PAD_Y * 2 + title.length * TITLE_LEADING + (sub.length ? GAP + sub.length * SUB_LEADING : 0);
  const box = around(item.form, width, inner);
  return {
    title,
    sub,
    note,
    // A box under a note is no narrower than the note, and tall enough not to look like a strip.
    width: note.length ? Math.max(box.width, Math.ceil(widest(note, TYPE.body, "medium")) + 12) : box.width,
    height: note.length ? Math.max(box.height, 64) : box.height,
    inner,
    text,
    centered: !long,
  };
}

export function drawBox(shapes: Shape[], item: Item, words: Label, box: { x: number; y: number; width: number; height: number }, noteAbove = true): void {
  shapes.push({ type: "box", form: item.form, key: item.id, ...box, role: item.role, dashed: item.dashed });
  const { centered } = words;
  const x = centered ? box.x + box.width / 2 : box.x + PAD_X;
  const shift = item.form === "person" ? FIGURE / 2 : item.form === "store" ? CAP / 2 : 0;
  const top = box.y + (box.height - words.inner) / 2 + shift + PAD_Y;
  const next = setLines(shapes, words.title, x, top, { size: TYPE.label, leading: TITLE_LEADING, weight: "bold", tone: item.role === "base" ? "ink" : item.role, centered });
  const noteTop = noteAbove ? box.y - noteRoom(words) : box.y + box.height + NOTE_GAP;
  setLines(shapes, words.note, box.x + box.width / 2, noteTop, { size: TYPE.body, leading: SUB_LEADING, tone: "sub", centered: true });
  setLines(shapes, words.sub, x, next + GAP, { size: TYPE.body, leading: SUB_LEADING, tone: "sub", centered });
}

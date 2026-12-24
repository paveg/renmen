import { fontOf } from "./font.ts";
import type { Face, Style } from "./theme.ts";

/** A piece of text set in one script's face. */
export interface Run {
  text: string;
  script: "latin" | "kiwi" | "yomogi" | "code";
}
export type Line = Run[];
export type Weight = "medium" | "bold";

interface Char {
  text: string;
  code: boolean;
}

let style: Style = "sketch";
/** What `wrap` has returned for the diagram being laid out: the layouts that are tried share most of it. */
let wrapped: Map<string, Line[]> | null = null;
/** Run a layout with its text set in the faces of a style. The layout must not be async. */
export function setIn<T>(wanted: Style, layout: () => T): T {
  const before = [style, wrapped] as const;
  [style, wrapped] = [wanted, new Map()];
  try {
    return layout();
  } finally {
    [style, wrapped] = before;
  }
}
function scriptOf({ text, code }: Char): Run["script"] {
  const has = (face: Face) => fontOf(face).advance(text) !== null;
  // The code face has Latin only; anything else in a code span is set like the text around it.
  if (code && has("code")) return "code";
  // No face has every character, so the others stand in.
  const order = style === "sketch" ? (["latin", "kiwi", "yomogi"] as const) : (["latin", "yomogi", "kiwi"] as const);
  return order.find(has) ?? "kiwi";
}

// The package's entry also loads an HTML parser, which takes longer than drawing a diagram, so take the two files needed. Its version is pinned for this.
const part = (path: string) => import(new URL(path, import.meta.resolve("budoux")).href);
const [{ Parser }, { model }] = (await Promise.all([part("parser.js"), part("data/models/ja.js")])) as [Pick<typeof import("budoux"), "Parser">, { model: Record<string, Record<string, number>> }];
const budoux = new Parser(model);
const CODE_SCALE = 0.94;
/** Marks that may not start a line, and marks that may not end one. */
const NOT_FIRST = /^[、。，．・·：；！？」』）】〉》〕ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ,.:;!?)\]}%]/u;
const NOT_LAST = /[「『（【〈《〔(\[{]$/u;

export const faceOf = ({ script }: Run, weight: Weight): Face => (script === "latin" && weight === "bold" ? "latinBold" : script);
export const sizeOf = ({ script }: Run, size: number): number => (script === "code" ? size * CODE_SCALE : size);

/** Split `code` spans written in backticks from the text around them. */
function toChars(source: string): Char[] {
  const out: Char[] = [];
  const parts = source.split("`");
  // An unpaired backtick is an ordinary character.
  if (parts.length % 2 === 0) {
    const tail = parts.pop()!;
    parts[parts.length - 1] += `\`${tail}`;
  }
  parts.forEach((part, i) => {
    for (const text of part) out.push({ text, code: i % 2 === 1 });
  });
  return out;
}

function toRuns(chars: Char[]): Line {
  const runs: Line = [];
  const japanese = (script?: Run["script"]) => script === "kiwi" || script === "yomogi";
  chars.forEach((char, i) => {
    const last = runs.at(-1);
    let script = scriptOf(char);
    if (char.text === " " && !char.code) {
      // A space beside Japanese is as wide before Latin as after it.
      const next = chars[i + 1] && scriptOf(chars[i + 1]);
      script = [last?.script, next].find(japanese) ?? script;
    }
    if (last?.script === script) last.text += char.text;
    else runs.push({ text: char.text, script });
  });
  return runs;
}

function trim(chars: Char[]): Char[] {
  let start = 0;
  let end = chars.length;
  while (start < end && chars[start].text.trim() === "") start++;
  while (end > start && chars[end - 1].text.trim() === "") end--;
  return chars.slice(start, end);
}

/** Whether some bundled font can draw a character. */
export const drawable = (char: string): boolean => (["kiwi", "latin", "yomogi"] as const).some((face) => fontOf(face).advance(char) !== null);

/** A character that no bundled font can draw. */
export class MissingGlyph extends Error {
  constructor(char: string) {
    super(`the font has no glyph for "${char}" (U+${char.codePointAt(0)!.toString(16).toUpperCase()})`);
  }
}

export function widthOf(line: Line, size: number, weight: Weight): number {
  let width = 0;
  for (const run of line) {
    const font = fontOf(faceOf(run, weight));
    for (const char of run.text) {
      const advance = font.advance(char);
      if (advance === null) throw new MissingGlyph(char);
      width += advance * sizeOf(run, size);
    }
  }
  return width;
}

/** The units a line may break between: phrases (文節), Latin words, and the items of a ・ list. Never inside a code span. */
function phrases(chars: Char[]): Char[][] {
  const starts = new Set<number>();
  let at = 0;
  for (const phrase of budoux.parse(chars.map((char) => char.text).join(""))) {
    starts.add(at);
    at += [...phrase].length;
  }
  const blank = (char: Char) => char.text === " ";
  const units: Char[][] = [];
  chars.forEach((char, i) => {
    const before = chars[i - 1];
    const mayBreak = () => {
      if (before.code && char.code) return false;
      // The marks that matter are those that would end up on either side of the break.
      let [l, r] = [i - 1, i];
      while (l >= 0 && blank(chars[l])) l--;
      while (r < chars.length && blank(chars[r])) r++;
      const [left, right] = [chars[l], chars[r]];
      if (!left || !right || NOT_LAST.test(left.text) || NOT_FIRST.test(right.text)) return false;
      if (blank(before) || /[・、。]/.test(before.text)) return true;
      return starts.has(i) && !(/\w/.test(before.text) && /\w/.test(char.text));
    };
    if (before && !mayBreak()) units.at(-1)!.push(char);
    else units.push([char]);
  });
  return units;
}

/**
 * Break text into the fewest lines that fit `max`, with those lines as even as possible.
 * A phrase wider than `max` stays whole, so the caller must size its box from the result.
 */
export function wrap(source: string, size: number, weight: Weight, max: number): Line[] {
  const key = `${size} ${weight} ${max} ${source}`;
  const lines = wrapped?.get(key) ?? broken(source, size, weight, max);
  wrapped?.set(key, lines);
  return lines;
}

function broken(source: string, size: number, weight: Weight, max: number): Line[] {
  return source.split("\\n").flatMap((paragraph) => {
    const units = phrases(trim(toChars(paragraph)));
    const count = units.length;
    if (count === 0) return [];
    const lineAt = (from: number, to: number) => trim(units.slice(from, to).flat());
    // Where each unit starts and ends in the paragraph set as one line, without the spaces around it.
    const [starts, inks]: number[][] = [[], []];
    let [at, ink] = [0, 0];
    const flat = toRuns(units.flat()).flatMap((run) => [...run.text].map((text) => ({ text, width: widthOf([{ ...run, text }], size, weight) })));
    let next = 0;
    for (const unit of units) {
      let start: number | null = null;
      for (let i = 0; i < unit.length; i++, next++) {
        const { text, width } = flat[next];
        if (text.trim() !== "") start ??= at;
        at += width;
        if (text.trim() !== "") ink = at;
      }
      starts.push(start ?? at);
      inks.push(ink);
    }
    const width = (from: number, to: number) => Math.max(0, inks[to - 1] - starts[from]);
    const limit = Math.max(max, ...units.map((_, i) => width(i, i + 1)));

    let lines = 0;
    for (let from = 0; from < count; lines++) {
      let to = from + 1;
      while (to < count && width(from, to + 1) <= limit) to++;
      from = to;
    }
    const ideal = width(0, count) / lines;
    // cost[n][to]: the least unevenness of units before `to` set in n lines.
    const cost = Array.from({ length: lines + 1 }, () => new Array<number>(count + 1).fill(Infinity));
    const back = Array.from({ length: lines + 1 }, () => new Array<number>(count + 1).fill(0));
    cost[0][0] = 0;
    for (let n = 1; n <= lines; n++) {
      for (let to = n; to <= count; to++) {
        for (let from = to - 1; from >= n - 1; from--) {
          const w = width(from, to);
          if (w > limit) break;
          const total = cost[n - 1][from] + (w - ideal) ** 2;
          if (total < cost[n][to]) {
            cost[n][to] = total;
            back[n][to] = from;
          }
        }
      }
    }
    const out: Line[] = [];
    for (let n = lines, to = count; n > 0; n--) {
      out.unshift(toRuns(lineAt(back[n][to], to)));
      to = back[n][to];
    }
    return out;
  });
}

export const plain = (source: string): string => source.replaceAll("\\n", " ").replaceAll("`", "");

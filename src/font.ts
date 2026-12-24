import { readFileSync } from "node:fs";

/** Advance widths read from a TrueType file's cmap and hmtx tables. Kerning is ignored. */
export class Font {
  readonly data: Buffer;
  readonly #tables = new Map<string, number>();
  readonly #upm: number;
  readonly #longMetrics: number;
  readonly #segments: number;
  readonly #cache = new Map<string, number | null>();

  constructor(data: Buffer) {
    this.data = data;
    for (let i = 0; i < data.readUInt16BE(4); i++) {
      const at = 12 + i * 16;
      this.#tables.set(data.toString("latin1", at, at + 4), data.readUInt32BE(at + 8));
    }
    this.#upm = data.readUInt16BE(this.#table("head") + 18);
    this.#longMetrics = data.readUInt16BE(this.#table("hhea") + 34);
    this.#segments = this.#findSegments();
  }

  #table(tag: string): number {
    const offset = this.#tables.get(tag);
    if (offset === undefined) throw new Error(`font has no ${tag} table`);
    return offset;
  }

  #findSegments(): number {
    const cmap = this.#table("cmap");
    for (let i = 0; i < this.data.readUInt16BE(cmap + 2); i++) {
      const at = cmap + this.data.readUInt32BE(cmap + 8 + i * 8);
      if (this.data.readUInt16BE(at) === 4) return at;
    }
    throw new Error("font has no format 4 cmap");
  }

  #glyph(code: number): number {
    if (code > 0xffff) return 0;
    const b = this.data;
    const base = this.#segments;
    const size = b.readUInt16BE(base + 6);
    for (let i = 0; i < size; i += 2) {
      if (code > b.readUInt16BE(base + 14 + i)) continue;
      const start = b.readUInt16BE(base + 16 + size + i);
      if (code < start) return 0;
      const delta = b.readUInt16BE(base + 16 + size * 2 + i);
      const rangeAt = base + 16 + size * 3 + i;
      const range = b.readUInt16BE(rangeAt);
      if (range === 0) return (code + delta) & 0xffff;
      const glyph = b.readUInt16BE(rangeAt + range + (code - start) * 2);
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  }

  /** Width of one character in em, or null when the font has no glyph for it. */
  advance(char: string): number | null {
    const known = this.#cache.get(char);
    if (known !== undefined) return known;
    const glyph = this.#glyph(char.codePointAt(0)!);
    const advance =
      glyph === 0
        ? null
        : this.data.readUInt16BE(this.#table("hmtx") + Math.min(glyph, this.#longMetrics - 1) * 4) / this.#upm;
    this.#cache.set(char, advance);
    return advance;
  }
}

const FILES = {
  latin: "ShantellSans-Medium-Latin.ttf",
  latinBold: "ShantellSans-Bold-Latin.ttf",
  klee: "KleeOne-SemiBold.ttf",
  yomogi: "Yomogi-Regular.ttf",
  code: "MPLUS1Code-Medium-Latin.ttf",
};
/** Shantell Sans has two weights. The Japanese faces have one, which the renderer thickens for bold. */
export type Face = keyof typeof FILES;

const loaded = new Map<Face, Font>();
/** A face, read from its file the first time it is used. */
export function fontOf(face: Face): Font {
  let font = loaded.get(face);
  if (!font) loaded.set(face, (font = new Font(readFileSync(new URL(`../fonts/${FILES[face]}`, import.meta.url)))));
  return font;
}

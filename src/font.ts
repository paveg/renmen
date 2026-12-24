import { readFileSync } from "node:fs";
import { sfnt, woff2, type Table } from "./sfnt.ts";

/** A TrueType file: advance widths from its cmap and hmtx tables (kerning is ignored), and cut-down copies. */
export class Font {
  readonly data: Buffer;
  readonly #tables = new Map<string, number>();
  readonly #lengths = new Map<string, number>();
  readonly #upm: number;
  readonly #longMetrics: number;
  readonly #segments: number;
  readonly #cache = new Map<string, number | null>();

  constructor(data: Buffer) {
    this.data = data;
    for (let i = 0; i < data.readUInt16BE(4); i++) {
      const at = 12 + i * 16;
      this.#tables.set(data.toString("latin1", at, at + 4), data.readUInt32BE(at + 8));
      this.#lengths.set(data.toString("latin1", at, at + 4), data.readUInt32BE(at + 12));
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

  #copy(tag: string): Buffer {
    const at = this.#table(tag);
    return Buffer.from(this.data.subarray(at, at + this.#lengths.get(tag)!));
  }

  /** The bytes of a glyph's outline. */
  #outline(glyph: number): Buffer {
    const [head, loca, glyf] = [this.#table("head"), this.#table("loca"), this.#table("glyf")];
    const at = (index: number) => (this.data.readInt16BE(head + 50) ? this.data.readUInt32BE(loca + index * 4) : this.data.readUInt16BE(loca + index * 2) * 2);
    return this.data.subarray(glyf + at(glyph), glyf + at(glyph + 1));
  }

  /** The font with only the glyphs for these characters. */
  #cut(chars: string): Table[] {
    const codes = [...new Set([...chars].map((char) => char.codePointAt(0)!))].sort((a, b) => a - b);
    const kept = [0];
    const renumber = new Map([[0, 0]]);
    const keep = (glyph: number) => {
      if (!renumber.has(glyph)) renumber.set(glyph, kept.push(glyph) - 1);
      return renumber.get(glyph)!;
    };
    const mapped = codes.map((code) => [code, keep(this.#glyph(code))] as const);

    // Glyphs built from others name them by number, and add them to the list as it is walked.
    const outlines: Buffer[] = [];
    for (let i = 0; i < kept.length; i++) {
      const outline = Buffer.from(this.#outline(kept[i]));
      outlines.push(outline);
      if (outline.length === 0 || outline.readInt16BE(0) >= 0) continue;
      for (let at = 10, more = true; more; ) {
        const flags = outline.readUInt16BE(at);
        outline.writeUInt16BE(keep(outline.readUInt16BE(at + 2)), at + 2);
        at += 4 + (flags & 0x1 ? 4 : 2) + (flags & 0x8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
        more = (flags & 0x20) !== 0;
      }
    }
    const count = kept.length;
    const loca = Buffer.alloc((count + 1) * 4);
    const padded = outlines.map((outline) => Buffer.concat([outline, Buffer.alloc(-outline.length & 3)]));
    padded.reduce((end, outline, i) => loca.writeUInt32BE(end + outline.length, (i + 1) * 4) && end + outline.length, 0);

    const source = this.#table("hmtx");
    const hmtx = Buffer.alloc(count * 4);
    kept.forEach((glyph, i) => {
      const long = Math.min(glyph, this.#longMetrics - 1);
      hmtx.writeUInt16BE(this.data.readUInt16BE(source + long * 4), i * 4);
      hmtx.writeInt16BE(this.data.readInt16BE(source + (glyph === long ? long * 4 + 2 : this.#longMetrics * 4 + (glyph - this.#longMetrics) * 2)), i * 4 + 2);
    });

    const [head, hhea, maxp] = [this.#copy("head"), this.#copy("hhea"), this.#copy("maxp")];
    head.writeInt16BE(1, 50);
    hhea.writeUInt16BE(count, 34);
    maxp.writeUInt16BE(count, 4);
    const post = Buffer.alloc(32);
    post.writeUInt32BE(0x30000);
    return [
      ["OS/2", this.#copy("OS/2")], ["cmap", cmapOf(mapped)], ["glyf", Buffer.concat(padded)], ["head", head], ["hhea", hhea],
      ["hmtx", hmtx], ["loca", loca], ["maxp", maxp], ["name", this.#copy("name")], ["post", post],
    ];
  }

  ttf(chars: string): Buffer {
    return sfnt(this.#cut(chars));
  }
  woff2(chars: string): Buffer {
    return woff2(this.#cut(chars));
  }
}

/** A format 4 cmap with one segment per character. */
function cmapOf(mapped: (readonly [code: number, glyph: number])[]): Buffer {
  const segments = [...mapped.filter(([code]) => code < 0xffff), [0xffff, 0] as const];
  const count = segments.length;
  const size = 16 + count * 8;
  const out = Buffer.alloc(12 + size);
  out.writeUInt16BE(1, 2);
  out.writeUInt16BE(3, 4);
  out.writeUInt16BE(1, 6);
  out.writeUInt32BE(12, 8);
  const power = 31 - Math.clz32(count);
  [4, size, 0, count * 2, 2 ** (power + 1), power, count * 2 - 2 ** (power + 1)].forEach((value, i) => out.writeUInt16BE(value, 12 + i * 2));
  segments.forEach(([code, glyph], i) => {
    out.writeUInt16BE(code, 26 + i * 2);
    out.writeUInt16BE(code, 28 + (count + i) * 2);
    out.writeUInt16BE((glyph - code) & 0xffff, 28 + (count * 2 + i) * 2);
  });
  // The last segment maps U+FFFF to no glyph.
  out.writeUInt16BE(1, 28 + (count * 3 - 1) * 2);
  return out;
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

import { brotliCompressSync, constants } from "node:zlib";

export type Table = [tag: string, data: Buffer];

const pad = (data: Buffer) => Buffer.concat([data, Buffer.alloc(-data.length & 3)]);
function checksum(data: Buffer): number {
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum = (sum + data.readUInt32BE(i)) >>> 0;
  return sum;
}

/** Put tables, sorted by tag, into a TrueType file. */
export function sfnt(tables: Table[]): Buffer {
  const count = tables.length;
  const power = 31 - Math.clz32(count);
  const header = Buffer.alloc(12 + count * 16);
  header.writeUInt32BE(0x10000, 0);
  [count, 2 ** power * 16, power, (count - 2 ** power) * 16].forEach((value, i) => header.writeUInt16BE(value, 4 + i * 2));
  const head = tables.find(([tag]) => tag === "head")![1];
  head.writeUInt32BE(0, 8);
  let offset = header.length;
  const bodies = tables.map(([tag, data], i) => {
    const body = pad(data);
    header.write(tag, 12 + i * 16, "latin1");
    [checksum(body), offset, data.length].forEach((value, j) => header.writeUInt32BE(value, 16 + i * 16 + j * 4));
    offset += body.length;
    return body;
  });
  const file = Buffer.concat([header, ...bodies]);
  const headAt = header.readUInt32BE(12 + tables.findIndex(([tag]) => tag === "head") * 16 + 8);
  file.writeUInt32BE((0xb1b0afba - checksum(file)) >>> 0, headAt + 8);
  return file;
}

/** Tables in the order WOFF2 numbers them, as far as they are used here. */
const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca"];

/** The same as a WOFF2 file. Its optional reordering of outlines is left out: it saves about a tenth, and takes far longer than the rest. */
export function woff2(tables: Table[]): Buffer {
  const file = sfnt(tables);
  const base128 = (value: number): number[] => {
    const out = [value & 0x7f];
    for (let rest = value >>> 7; rest > 0; rest >>>= 7) out.unshift((rest & 0x7f) | 0x80);
    return out;
  };
  const sorted = tables.toSorted(([a], [b]) => KNOWN.indexOf(a) - KNOWN.indexOf(b));
  // For outlines, 3 is the number that says "as they are".
  const directory = Buffer.from(sorted.flatMap(([tag, data]) => [KNOWN.indexOf(tag) | (tag === "glyf" || tag === "loca" ? 0xc0 : 0), ...base128(data.length)]));
  const body = brotliCompressSync(Buffer.concat(sorted.map(([, data]) => data)), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT },
  });
  const header = Buffer.alloc(48);
  header.write("wOF2", "latin1");
  header.writeUInt32BE(0x10000, 4);
  header.writeUInt16BE(tables.length, 12);
  header.writeUInt32BE(file.length, 16);
  header.writeUInt32BE(body.length, 20);
  const out = pad(Buffer.concat([header, directory, body]));
  out.writeUInt32BE(out.length, 8);
  return out;
}

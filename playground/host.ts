import { sha256 as digest } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { Buffer } from "buffer";
import { model } from "../node_modules/budoux/module/data/models/ja.js";
import { Parser } from "../node_modules/budoux/module/parser.js";
import * as host from "./host.ts";

Object.assign(globalThis, { Buffer });

export class FontNeeded extends Error {
  readonly file: string;
  constructor(file: string) {
    super(`${file} is not loaded`);
    this.file = file;
  }
}
export const fonts = new Map<string, Buffer>();
export function readFont(file: string): Buffer {
  const font = fonts.get(file);
  if (!font) throw new FontNeeded(file);
  return font;
}

const BLOCK = 65536;
function storedBrotli(data: Buffer): Buffer {
  const out: Buffer[] = [];
  for (let at = 0; at < data.length; at += BLOCK) {
    const part = data.subarray(at, at + BLOCK);
    const header = Buffer.alloc(3);
    // The stream opens with one bit more, for the window size.
    header.writeUIntLE((((part.length - 1) << 3) | (1 << 19)) << (at === 0 ? 1 : 0), 0, 3);
    out.push(header, part);
  }
  return Buffer.concat([...out, Buffer.from([3])]);
}

export const sha256 = (text: string): string => bytesToHex(digest(utf8ToBytes(text)));

export const readResvg = (): Buffer => {
  throw new Error("the playground draws no PNG");
};

export { model, Parser, storedBrotli as brotli };

host satisfies typeof import("../src/host.ts");

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { brotliCompressSync, constants } from "node:zlib";

export const readFont = (file: string): Buffer => readFileSync(new URL(`../fonts/${file}`, import.meta.url));

export const brotli = (data: Buffer): Buffer =>
  brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT } });

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

export const readResvg = (): Buffer => readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"));

// The package's entry also loads an HTML parser, which takes longer than drawing a diagram, so take the two files needed. Its version is pinned for this.
const part = (path: string) => import(new URL(path, import.meta.resolve("budoux")).href);
export const [{ Parser }, { model }] = (await Promise.all([part("parser.js"), part("data/models/ja.js")])) as [Pick<typeof import("budoux"), "Parser">, { model: Record<string, Record<string, number>> }];

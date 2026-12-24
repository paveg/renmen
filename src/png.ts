import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { fontOf, type Face } from "./font.ts";

let ready: Promise<void> | undefined;

/** Rasterise an SVG made with `embedFonts: false`: resvg reads font files, not @font-face. */
export async function toPng(svg: string, faces: Iterable<Face>, scale: number): Promise<Uint8Array> {
  ready ??= initWasm(readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));
  await ready;
  const image = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    font: { fontBuffers: [...faces].map((face) => fontOf(face).data), defaultFontFamily: "Klee One" },
  });
  return image.render().asPng();
}

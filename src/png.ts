import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fontOf, type Face } from "./font.ts";

/** Loaded only for a PNG: an SVG needs none of it. */
let loading: Promise<typeof import("@resvg/resvg-wasm")> | undefined;
async function load() {
  const resvg = await import("@resvg/resvg-wasm");
  await resvg.initWasm(readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));
  return resvg;
}

/** Rasterise an SVG made with `embedFonts: false`: resvg reads font files, not @font-face. */
export async function toPng(svg: string, chars: Map<Face, string>, scale: number): Promise<Uint8Array> {
  const { Resvg } = await (loading ??= load());
  const image = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    font: { fontBuffers: [...chars].map(([face, used]) => fontOf(face).ttf(used)), defaultFontFamily: "Klee One" },
  });
  return image.render().asPng();
}

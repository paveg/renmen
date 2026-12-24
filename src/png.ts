import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fontOf } from "./font.ts";
import type { Face } from "./theme.ts";

/** Loaded only for a PNG: an SVG needs none of it. */
let loading: Promise<typeof import("@resvg/resvg-wasm")> | undefined;
async function load() {
  const resvg = await import("@resvg/resvg-wasm");
  try {
    await resvg.initWasm(readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));
  } catch (error) {
    // The program that calls this may use resvg as well.
    if (!/already initialized/i.test(String(error))) throw error;
  }
  return resvg;
}

/** More pixels than this can exhaust the memory resvg has, which it reports as "unreachable". */
const MOST_PIXELS = 1e8;

/** Rasterise an SVG made with `embedFonts: false`: resvg reads font files, not @font-face. */
export async function toPng(svg: string, chars: Map<Face, string>, { width, height }: { width: number; height: number }, scale: number): Promise<Uint8Array> {
  if (width * height * scale ** 2 > MOST_PIXELS) throw new Error(`a PNG of ${Math.round(width * scale)} x ${Math.round(height * scale)} px is too large; use a smaller scale`);
  const { Resvg } = await (loading ??= load());
  const image = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    font: { fontBuffers: [...chars].map(([face, used]) => fontOf(face).ttf(used)), defaultFontFamily: "Kiwi Maru" },
  });
  return image.render().asPng();
}

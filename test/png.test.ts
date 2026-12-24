import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { initWasm } from "@resvg/resvg-wasm";
import { renderPng } from "../src/index.ts";

test("draws a PNG in a program that has already started resvg", async () => {
  await initWasm(readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));
  assert.ok((await renderPng("lane\n a A")).png.length > 0);
});

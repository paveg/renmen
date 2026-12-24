import assert from "node:assert/strict";
import { test } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import { Font, fontOf } from "../src/font.ts";

test("a cut-down font keeps the widths of its characters and holds no others", () => {
  for (const [face, chars] of [["klee", "図をガ髙é A-1"], ["yomogi", "図をガ"], ["latin", "Aé-1"], ["code", "a.b"]] as const) {
    const cut = new Font(fontOf(face).ttf(chars));
    for (const char of chars) assert.equal(cut.advance(char), fontOf(face).advance(char), `${face} ${char}`);
    assert.equal(cut.advance("Z"), null);
    assert.ok(cut.data.length < 20_000);
  }
});

test("a WOFF2 file states its own length and holds tables that decompress", () => {
  const file = fontOf("klee").woff2("図を描く");
  assert.equal(file.toString("latin1", 0, 4), "wOF2");
  assert.equal(file.readUInt32BE(8), file.length);
  const size = file.readUInt32BE(20);
  const body = [0, 1, 2, 3].map((padding) => file.subarray(file.length - padding - size, file.length - padding)).flatMap((data) => {
    try {
      return [brotliDecompressSync(data)];
    } catch {
      return [];
    }
  });
  assert.ok(body.some((data) => data.length > size));
});

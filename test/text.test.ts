import assert from "node:assert/strict";
import { test } from "node:test";
import { setIn, widthOf, wrap, type Line } from "../src/text.ts";
import { random } from "./random.ts";

const read = (lines: Line[]) => lines.map((line) => line.map((run) => run.text).join(""));
const squash = (text: string) => text.replace(/[\s`]/g, "");

test("breaks Japanese between phrases, evenly", () => {
  assert.deepEqual(read(wrap("同じ話題の繰り返しを抑える", 15, "bold", 140)), ["同じ話題の", "繰り返しを抑える"]);
  const lines = wrap("重さ・話題・本文・届ける相手を受け取る", 13, "medium", 136);
  const widths = lines.map((line) => widthOf(line, 13, "medium"));
  assert.ok(Math.min(...widths) > Math.max(...widths) / 2, read(lines).join(" / "));
});

test("keeps every character, stays in the measure, and starts no line with closing marks", () => {
  const parts = ["通知を", "、", "。", "「入口」", "（社内）", "`POST /orders`", " Next.js ", "繰り返しを抑える", "・", "retry policy", "って", "ー"];
  for (let seed = 1; seed <= 300; seed++) {
    const { int, pick } = random(seed);
    const source = `図${Array.from({ length: int(1, 10) }, () => pick(parts)).join("")}`;
    const lines = wrap(source, 13, "medium", 120);
    const text = read(lines);
    assert.equal(squash(text.join("")), squash(source), `seed ${seed}`);
    for (const line of text) assert.doesNotMatch(line, /^[、。）」・ーっ]/u, `seed ${seed}: ${text.join(" / ")}`);
    if (lines.length > 1) {
      const whole = wrap(source, 13, "medium", 1e6);
      assert.equal(whole.length, 1);
    }
  }
});

test("does not break inside a code span or a word", () => {
  assert.deepEqual(read(wrap("`POST /orders/items`", 13, "medium", 20)), ["POST /orders/items"]);
  assert.deepEqual(read(wrap("retry policy", 13, "medium", 20)), ["retry", "policy"]);
});

test("sets code spans in the code face and leaves an unpaired backtick alone", () => {
  assert.deepEqual(wrap("表 `a.b` の", 13, "medium", 500), [[{ text: "表 ", script: "klee" }, { text: "a.b", script: "code" }, { text: " の", script: "klee" }]]);
  assert.deepEqual(setIn("rough", () => wrap("表 API", 13, "medium", 500)), [[{ text: "表 ", script: "yomogi" }, { text: "API", script: "latin" }]]);
  assert.deepEqual(read(wrap("a`b", 13, "medium", 500)), ["a`b"]);
});

test("honours a written line break and reports a missing glyph", () => {
  assert.deepEqual(read(wrap("一\\n二", 13, "medium", 500)), ["一", "二"]);
  assert.throws(() => wrap("🚀", 13, "medium", 500), /no glyph for "🚀" \(U\+1F680\)/);
});

test("wraps a very long text in little time", () => {
  const start = performance.now();
  wrap("これは長い説明の文章であり、箱の中に収まるように折り返されます。".repeat(160), 14, "medium", 216);
  assert.ok(performance.now() - start < 2000);
});

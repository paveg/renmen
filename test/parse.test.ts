import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, parse } from "../src/index.ts";

test("reads marks before or after a label", () => {
  for (const line of ["edge a -> b @ok ~ : 済み", "edge a -> b : 済み @ok ~"]) {
    const flow = parse(`lane\n a A\nlane\n b B\n${line}`);
    assert.ok(flow.kind === "flow");
    const [{ role, dashed, label }] = flow.sections[0].edges;
    assert.deepEqual({ role, dashed, label }, { role: "ok", dashed: true, label: "済み" });
  }
});

test("tells an explanation in the box from one beside it", () => {
  const flow = parse("lane\n a A | in || out\n b B || out\n c C | in");
  assert.ok(flow.kind === "flow");
  assert.deepEqual(flow.sections[0].lanes[0].nodes.map(({ sub, note }) => [sub, note]), [["in", "out"], ["", "out"], ["in", ""]]);
});

test("draws every pair of a many-to-many edge", () => {
  const flow = parse("lane\n a A\n b B\nlane\n c C\n d D\nedge a b -> c, d");
  assert.ok(flow.kind === "flow");
  assert.deepEqual(flow.sections[0].edges.map((e) => e.from.id + e.to.id), ["ac", "ad", "bc", "bd"]);
});

for (const [name, source, message] of [
  ["an unknown id", "lane\n a A\nedge a -> x", /^line 3: no node x/],
  ["a repeated id", "lane\n a A\n a B", /^line 3: id a is already used/],
  ["an unknown role", "lane\n a A @blue", /^line 2: unknown role @blue; use @base/],
  ["an edge to itself", "lane\n a A\nedge a -> a", /^line 3: a points at itself/],
  ["an unknown setting", "set size 3", /^line 1: no setting "size"; use style, legend/],
  ["an unknown value", "set style neon", /^line 1: set style to sketch, rough/],
  ["an unknown form", "lane\n a A [cloud]", /^line 2: unknown form \[cloud\]; use \[decision\]/],
  ["a group with no nodes", "lane\n a A\n group B", /^line 3: this group has no nodes/],
  ["a node before any lane", " a A", /^line 1: .*needs a lane/],
  ["an unknown keyword", "lane\nnode A", /^line 2: unknown keyword "node"/],
  ["mixed kinds", "lane\n a A\nactor b B", /^line 3: "actor" belongs to a sequence/],
  ["a node with no label", "lane\n a", /^line 2: a needs a label/],
  ["a repeated edge", "lane\n a A\nlane\n b B\nedge a -> b\nedge a -> b", /^line 6: .*already drawn/],
  ["edges across sections", "section 一\nlane\n a A\nsection 二\nlane\n b B\nedge a -> b", /^line 7: .*different sections/],
  ["an empty lane", "lane\nlane\n a A", /^line 1: this lane has no nodes/],
  ["a zone with no lanes", "zone A\nzone B\nlane\n a A", /^line 2: the zone above has no lanes/],
  ["an empty file", "title x", /nothing to draw/],
] as const) {
  test(`rejects ${name}`, () => assert.throws(() => parse(source), { message }));
}

test("reads a file with a byte order mark, tabs, and letters typed apart from their marks", () => {
  const plain = parse("title 図\nlane\n a ガイド é");
  const other = parse("\uFEFFtitle 図\nlane\n\ta\tガイド é".normalize("NFD").replace("図", "図"));
  assert.ok(plain.kind === "flow" && other.kind === "flow");
  assert.equal(other.title, "図");
  assert.equal(other.sections[0].lanes[0].nodes[0].title, plain.sections[0].lanes[0].nodes[0].title);
});

test("names the line of a character no font has", () => {
  assert.throws(() => compose(parse("# 🎉\nlane\n a 完了 🎉")), { message: /^line 3: the font has no glyph for "🎉" \(U\+1F389\)/ });
  assert.doesNotThrow(() => compose(parse("lane\n a 1 ≤ 2 ❶ ㎥ 剝")));
});

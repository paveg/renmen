import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, parse, type Scene } from "../src/index.ts";
import { settle } from "../src/layout/flow.ts";
import { widthOf } from "../src/text.ts";
import { random, randomFlow, randomSequence } from "./random.ts";

interface Rect { left: number; right: number; top: number; bottom: number; what: string }
const hits = (a: Rect, b: Rect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const holds = (a: Rect, b: Rect) => a.left <= b.left + 0.5 && b.right <= a.right + 0.5 && a.top <= b.top + 0.5 && b.bottom <= a.bottom + 0.5;

const boxes = (scene: Scene): Rect[] =>
  scene.shapes.filter((s) => s.type === "box").map((s) => ({ left: s.x, right: s.x + s.width, top: s.y, bottom: s.y + s.height, what: s.key }));
const words = (scene: Scene): Rect[] =>
  scene.shapes.filter((s) => s.type === "text").map((s) => {
    const width = widthOf(s.line, s.size, s.weight);
    const left = s.centered ? s.x - width / 2 : s.x;
    return { left, right: left + width, top: s.y - s.size * 0.8, bottom: s.y + s.size * 0.15, what: s.line.map((run) => run.text).join("") };
  });
const frames = (scene: Scene): Rect[] =>
  scene.shapes.filter((s) => s.type === "frame").map((s) => ({ left: s.x, right: s.x + s.width, top: s.y, bottom: s.y + s.height, what: s.key }));
const edges = ({ left, right, top, bottom, what }: Rect): Rect[] => [
  { left, right, top: top - 1, bottom: top + 1, what }, { left, right, top: bottom - 1, bottom: bottom + 1, what },
  { left: left - 1, right: left + 1, top, bottom, what }, { left: right - 1, right: right + 1, top, bottom, what },
];
const lines = (scene: Scene, rules: boolean): Rect[] =>
  scene.shapes.filter((s) => s.type === "stroke").filter((s) => (s.role === "rule") === rules).flatMap((s) =>
    s.points.slice(1).map(([x, y], i) => {
      const [px, py] = s.points[i];
      // Half a px of body, so a line has an inside to intersect.
      return { left: Math.min(x, px) - 0.6, right: Math.max(x, px) + 0.6, top: Math.min(y, py) - 0.6, bottom: Math.max(y, py) + 0.6, what: s.key };
    }),
  );

function checkCommon(scene: Scene, name: string) {
  const [nodes, texts] = [boxes(scene), words(scene)];
  const page: Rect = { left: 0, right: scene.width, top: 0, bottom: scene.height, what: "page" };
  for (const rect of [...nodes, ...texts, ...lines(scene, false)]) assert.ok(holds(page, rect), `${name}: ${rect.what} leaves the page`);
  for (const frame of frames(scene)) {
    assert.ok(holds(page, frame), `${name}: ${frame.what} leaves the page`);
    for (const edge of edges(frame)) for (const rect of [...nodes, ...texts]) assert.ok(!hits(edge, rect), `${name}: ${frame.what} cuts "${rect.what}"`);
  }
  nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => assert.ok(!hits(a, b), `${name}: ${a.what} overlaps ${b.what}`)));
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => assert.ok(!hits(a, b), `${name}: "${a.what}" overlaps "${b.what}"`)));
  for (const node of nodes) for (const text of texts) assert.ok(!hits(node, text) || holds(node, text), `${name}: "${text.what}" sticks out of ${node.what}`);
}

for (const direction of ["right", "down"] as const) {
  test(`flow ${direction}: nothing overlaps, and lines keep off boxes they do not join`, () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { scene } = compose(parse(randomFlow(seed)), { direction });
      const name = `seed ${seed}`;
      checkCommon(scene, name);
      for (const line of lines(scene, false)) for (const node of boxes(scene)) {
        // A line's end reaches the edge of its own box, never past it.
        const inside = { ...node, left: node.left + 1.5, right: node.right - 1.5, top: node.top + 1.5, bottom: node.bottom - 1.5 };
        assert.ok(!hits(inside, line), `${name}: line ${line.what} runs through ${node.what}`);
      }
      for (const line of lines(scene, false)) for (const text of words(scene)) assert.ok(!hits(line, text), `${name}: line ${line.what} runs through "${text.what}"`);
    }
  });
}

test("sequence: nothing overlaps, and lifelines stop at words", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const { scene } = compose(parse(randomSequence(seed)));
    checkCommon(scene, `seed ${seed}`);
    for (const line of lines(scene, true)) for (const text of words(scene)) assert.ok(!hits(line, text), `seed ${seed}: lifeline ${line.what} crosses "${text.what}"`);
  }
});

test("a zone frames its own lanes and no others", () => {
  for (const direction of ["right", "down"] as const) {
    const { scene } = compose(parse("lane\n a A\nzone VPC\nlane\n b B\nlane\n c C\nzone\nlane\n d D\nedge a -> b : 済み\nedge d -> c : 返す"), { direction });
    const [frame, ...rest] = frames(scene);
    assert.equal(rest.length, 0);
    assert.deepEqual(boxes(scene).filter((box) => holds(frame, box)).map((box) => box.what), ["b", "c"]);
  }
});

test("nodes keep the order they are written in", () => {
  const { scene } = compose(parse(randomFlow(7)), { direction: "right" });
  const byLane = Map.groupBy(boxes(scene), (box) => box.what.split("_")[0]);
  for (const lane of byLane.values()) assert.deepEqual(lane.map((b) => b.what), lane.toSorted((a, b) => a.top - b.top).map((b) => b.what));
});

test("settle keeps order and gaps, and leaves slots that already fit", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { int } = random(seed);
    const slots = Array.from({ length: int(1, 8) }, () => ({ room: int(10, 80), via: "" }));
    const got = settle(slots, slots.map(() => int(-200, 200)));
    for (let i = 1; i < got.length; i++) assert.ok(got[i] - got[i - 1] >= (slots[i].room + slots[i - 1].room) / 2 + 18 - 1e-6);
    settle(slots, got).forEach((value, i) => assert.ok(Math.abs(value - got[i]) < 1e-6));
  }
});

test("picks the composition whose text stays readable, and warns when none does", () => {
  const wide = ["lane", " a 一", ...Array.from({ length: 7 }, (_, i) => `lane\n n${i} 段階の名前 | 説明の文章\nedge ${i ? `n${i - 1}` : "a"} -> n${i}`)].join("\n");
  const fitted = compose(parse(wide), { fit: 600 });
  assert.equal(fitted.smallest, 13);
  assert.deepEqual(fitted.warnings, []);
  const forced = compose(parse(wide), { fit: 600, direction: "right" });
  assert.match(forced.warnings[0], /smallest text is \d\.\dpx when shown 600px wide/);
});

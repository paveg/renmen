import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, parse, type Scene } from "../src/index.ts";
import { bend } from "../src/pen.ts";
import { settle } from "../src/layout/flow.ts";
import type { Point } from "../src/scene.ts";
import { widthOf } from "../src/text.ts";
import { random, randomFlow, randomSequence } from "./random.ts";

interface Rect { left: number; right: number; top: number; bottom: number; what: string }
const hits = (a: Rect, b: Rect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const holds = (a: Rect, b: Rect) => a.left <= b.left + 0.5 && b.right <= a.right + 0.5 && a.top <= b.top + 0.5 && b.bottom <= a.bottom + 0.5;

const boxes = (scene: Scene): (Rect & { form: string })[] =>
  scene.shapes.filter((s) => s.type === "box").map((s) => ({ left: s.x, right: s.x + s.width, top: s.y, bottom: s.y + s.height, what: s.key, form: s.form }));
const words = (scene: Scene): Rect[] =>
  scene.shapes.filter((s) => s.type === "text").map((s) => {
    const width = widthOf(s.line, s.size, s.weight);
    const left = s.centered ? s.x - width / 2 : s.x;
    return { left, right: left + width, top: s.y - s.size * 0.8, bottom: s.y + s.size * 0.15, what: s.line.map((run) => run.text).join("") };
  });
/** Whether a point is inside the outline of a box, by more than `slack` px. */
function within(node: Rect & { form?: string }, x: number, y: number, slack: number): boolean {
  const [hw, hh] = [(node.right - node.left) / 2, (node.bottom - node.top) / 2];
  const [dx, dy] = [Math.abs(x - (node.left + hw)), Math.abs(y - (node.top + hh))];
  if (dx > hw - slack || dy > hh - slack) return false;
  if (node.form === "decision") {
    // The tips are rounded, so a line meets the outline a little inside the corner.
    const [u, v] = [dx / hw, dy / hh];
    return u + v < 1 - slack / Math.min(hw, hh) && u < 0.96 - slack / hw && v < 0.96 - slack / hh;
  }
  if (node.form === "pill") {
    const r = Math.min(hw, hh);
    return Math.hypot(Math.max(0, dx - (hw - r)), Math.max(0, dy - (hh - r))) < r - slack;
  }
  if (node.form === "store") return dy < hh - 7 + 7 * Math.sqrt(1 - (dx / hw) ** 2) - slack;
  return true;
}
const frames = (scene: Scene): Rect[] =>
  scene.shapes.filter((s) => s.type === "frame").map((s) => ({ left: s.x, right: s.x + s.width, top: s.y, bottom: s.y + s.height, what: s.key }));
const edges = ({ left, right, top, bottom, what }: Rect): Rect[] => [
  { left, right, top: top - 1, bottom: top + 1, what }, { left, right, top: bottom - 1, bottom: bottom + 1, what },
  { left: left - 1, right: left + 1, top, bottom, what }, { left: right - 1, right: right + 1, top, bottom, what },
];
/** The points of a stroke, with its S-curves cut into steps short enough that their bounds hug the line. */
const path = (points: Point[], axis: "x" | "y"): Point[] =>
  points.flatMap((to, i): Point[] => {
    const from = points[i - 1];
    if (!from || Math.abs(from[0] - to[0]) <= 0.5 || Math.abs(from[1] - to[1]) <= 0.5) return [to];
    const [a, b] = bend(from, to, axis);
    return Array.from({ length: 96 }, (_, step) => {
      const t = (step + 1) / 96;
      const u = 1 - t;
      const on = (k: 0 | 1) => u ** 3 * from[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * to[k];
      return [on(0), on(1)];
    });
  });
const lines = (scene: Scene, rules: boolean): Rect[] =>
  scene.shapes.filter((s) => s.type === "stroke").filter((s) => (s.role === "rule") === rules).flatMap((s) =>
    path(s.points, s.axis).slice(1).map(([x, y], i, all) => {
      const [px, py] = i ? all[i - 1] : s.points[0];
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
  // What is filled hides what was drawn before it.
  scene.shapes.forEach((shape, i) => {
    if (shape.type !== "frame" && shape.type !== "panel" && shape.type !== "box") return;
    const area: Rect = { left: shape.x, right: shape.x + shape.width, top: shape.y, bottom: shape.y + shape.height, what: shape.type };
    const earlier = scene.shapes.slice(0, i).filter(({ type }) => type === "text").length;
    for (const text of texts.slice(0, earlier)) assert.ok(!hits(area, text), `${name}: a ${shape.type} hides "${text.what}"`);
  });
  for (const node of nodes) for (const text of texts) assert.ok(!hits(node, text) || holds(node, text), `${name}: "${text.what}" sticks out of ${node.what}`);
  for (const node of nodes) for (const text of texts.filter((t) => hits(node, t))) {
    for (const [x, y] of [[text.left, text.top], [text.right, text.top], [text.left, text.bottom], [text.right, text.bottom]]) {
      assert.ok(within(node, x, y, 0), `${name}: "${text.what}" crosses the outline of ${node.what}`);
    }
  }
}

/** Run a check over many seeds and report every seed that fails, so one run shows the whole picture. */
function eachSeed(count: number, check: (seed: number) => void) {
  const problems: string[] = [];
  for (let seed = 1; seed <= count; seed++) {
    try {
      check(seed);
    } catch (error) {
      problems.push((error as Error).message.split("\n")[0]);
    }
  }
  assert.equal(problems.length, 0, `${problems.length} of ${count}:\n${problems.slice(0, 20).join("\n")}`);
}

for (const direction of ["right", "down"] as const) {
  test(`flow ${direction}: nothing overlaps, and lines keep off boxes they do not join`, () => {
    eachSeed(400, (seed) => {
      const { scene } = compose(parse(randomFlow(seed)), { direction });
      const name = `seed ${seed}`;
      checkCommon(scene, name);
      for (const line of lines(scene, false)) {
        for (const node of boxes(scene)) {
          // A line's end reaches the outline of its own box, never past it.
          for (let step = 0; step <= 8; step++) {
            const x = line.left + 0.6 + ((line.right - line.left - 1.2) * step) / 8;
            const y = line.top + 0.6 + ((line.bottom - line.top - 1.2) * step) / 8;
            assert.ok(!within(node, x, y, 1.5), `${name}: line ${line.what} runs into ${node.what}`);
          }
        }
        for (const text of words(scene)) assert.ok(!hits(line, text), `${name}: line ${line.what} runs through "${text.what}"`);
      }
    });
  });
}

test("sequence: nothing overlaps, and lifelines stop at words", () => {
  eachSeed(400, (seed) => {
    const { scene } = compose(parse(randomSequence(seed)));
    checkCommon(scene, `seed ${seed}`);
    for (const line of lines(scene, true)) for (const text of words(scene)) assert.ok(!hits(line, text), `seed ${seed}: lifeline ${line.what} crosses "${text.what}"`);
  });
});

test("a case frames its own messages, and the next one is as wide", () => {
  const { scene } = compose(parse("actor a A\nactor b B\nactor c C\nmsg a -> b : 前\nwhen 有効\nmsg b -> c : 消す\nmsg b -> a : 返す\nwhen 期限切れ\nmsg b -> a : 断る\nwhen\nmsg a -> a : 後"));
  const [first, second, ...rest] = frames(scene);
  assert.equal(rest.length, 0);
  assert.deepEqual([first.left, first.right], [second.left, second.right]);
  const inside = (frame: Rect) => words(scene).filter((text) => holds(frame, text)).map(({ what }) => what);
  assert.deepEqual([inside(first), inside(second)], [["有効", "消す", "返す"], ["期限切れ", "断る"]]);
});

test("a zone frames its own lanes and no others", () => {
  for (const direction of ["right", "down"] as const) {
    const { scene } = compose(parse("lane\n a A\nzone VPC\nlane\n b B\nlane\n c C\nzone\nlane\n d D\nedge a -> b : 済み\nedge d -> c : 返す"), { direction });
    const [frame, ...rest] = frames(scene);
    assert.equal(rest.length, 0);
    assert.deepEqual(boxes(scene).filter((box) => holds(frame, box)).map((box) => box.what), ["b", "c"]);
  }
});

test("a note is outside its box across the page, and inside it down the page", () => {
  const source = parse("lane\n a 記録 | 毎日 || 手で変えた分\nlane\n b 学ぶ\nedge a -> b");
  for (const [direction, outside] of [["right", true], ["down", false]] as const) {
    const { scene } = compose(source, { direction });
    const box = boxes(scene).find(({ what }) => what === "a")!;
    const inside = words(scene).filter((text) => holds(box, text)).map(({ what }) => what);
    assert.deepEqual(inside, outside ? ["記録", "毎日"] : ["記録", "毎日", "手で変えた分"]);
  }
});

test("a chain is straight although the lanes put it a little to either side", () => {
  const { scene } = compose(parse("lane\n p 長い名\n a A\n q Q\nlane\n r R\n b B\n s 長い名\nlane\n c C\nedge a -> b\nedge b -> c"), { direction: "down" });
  const middle = boxes(scene).filter(({ what }) => "abc".includes(what)).map(({ left, right }) => Math.round((left + right) / 2));
  assert.equal(new Set(middle).size, 1);
});

test("a legend goes inside a loop with room for it, and below when asked", () => {
  const loop = parse("lane\n a 記録する\n f 返す\nlane\n b 学ぶことを決める\n e 上げることを決める\nlane\n c 試す\n d 確かめる\nedge a -> b\nedge b -> c ~\nedge c -> d\nedge d -> e\nedge e -> f\nedge f -> a\nlegend 人を待つ ~");
  for (const [legend, inside] of [["auto", true], ["below", false]] as const) {
    const { scene } = compose(loop, { direction: "right", legend });
    const text = words(scene).find(({ what }) => what === "人を待つ")!;
    assert.equal(text.bottom < Math.max(...boxes(scene).map(({ bottom }) => bottom)), inside);
  }
});

test("a legend stays below where no loop closes around the space", () => {
  for (const source of [
    "lane\n a A\n x X\nlane\n b B | 一\\n二\\n三\n y Y | 一\\n二\\n三\nlane\n c C\n z Z\nedge a -> b\nedge b -> c\nlegend 待つ ~",
    "section 一\nlane\n a A\nlane\n b B\nedge a -> b ~\nsection 二\nlane\n c C\nlane\n d D\nedge c -> d\nlegend 待つ ~",
  ]) {
    const { scene } = compose(parse(source), { direction: "right" });
    const key = words(scene).find(({ what }) => what === "待つ")!;
    assert.ok(key.top > Math.max(...boxes(scene).map(({ bottom }) => bottom)));
  }
});

test("edges that share an arrowhead share its label", () => {
  const { scene } = compose(parse("lane\n a A\n b B\n c C\n d D\nedge a b -> d : 済み"), { direction: "right" });
  assert.equal(words(scene).filter(({ what }) => what === "済み").length, 1);
});

test("nodes keep the order they are written in", () => {
  const { scene } = compose(parse(randomFlow(7)), { direction: "right" });
  const byLane = Map.groupBy(boxes(scene), (box) => box.what.split("_")[0]);
  for (const lane of byLane.values()) assert.deepEqual(lane.map((b) => b.what), lane.toSorted((a, b) => a.top - b.top).map((b) => b.what));
});

test("settle keeps order and gaps, and leaves slots that already fit", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { int } = random(seed);
    const apart = Array.from({ length: int(0, 7) }, () => int(10, 80));
    const got = settle(apart, [0, ...apart].map(() => int(-200, 200)));
    apart.forEach((distance, i) => assert.ok(got[i + 1] - got[i] >= distance - 1e-6));
    settle(apart, got).forEach((value, i) => assert.ok(Math.abs(value - got[i]) < 1e-6));
  }
});

test("picks the composition whose text stays readable, and warns when none does", () => {
  const wide = ["lane", " a 一", ...Array.from({ length: 7 }, (_, i) => `lane\n n${i} 段階の名前 | 説明の文章\nedge ${i ? `n${i - 1}` : "a"} -> n${i}`)].join("\n");
  const fitted = compose(parse(wide), { fit: 600 });
  assert.ok(fitted.smallest >= 12.5);
  assert.deepEqual(fitted.warnings, []);
  const forced = compose(parse(wide), { fit: 600, direction: "right" });
  assert.match(forced.warnings[0], /smallest text is \d\.\dpx when shown 600px wide/);
});

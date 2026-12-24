import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { renderPng, renderSvg, STYLES, TYPEFACES } from "../src/index.ts";

const source = readFileSync(new URL("../examples/notify.renmen", import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "renmen-"));
after(() => rmSync(dir, { recursive: true }));
const cli = (...args: string[]) => spawnSync(process.execPath, [new URL("../src/cli.ts", import.meta.url).pathname, ...args], { encoding: "utf8" });

test("the SVG is the same every time, follows the viewer's mode, and loads nothing", async () => {
  const { svg } = await renderSvg(source);
  assert.equal(svg, (await renderSvg(source)).svg);
  assert.match(svg, /@media\(prefers-color-scheme:dark\)/);
  assert.match(svg, /<title>通知は1つの入口に集める<\/title>/);
  assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg", ""), /https?:|url\((?!data:)/);
  assert.ok(svg.length < 80_000, `${svg.length} bytes`);
});

test("two SVGs share no class or font names, so both can be inlined", async () => {
  const names = (svg: string) => new Set(svg.match(/rm[0-9a-f]{8}/g));
  const [a, b] = [names((await renderSvg(source)).svg), names((await renderSvg(source, { style: "clean" })).svg)];
  assert.equal(a.size, 1);
  assert.ok(a.isDisjointFrom(b));
});

test("embeds no face for spaces alone", async () => {
  const { svg } = await renderSvg("lane\n a 表 `a` の");
  assert.equal(svg.match(/@font-face/g)?.length, 2);
});

test("a file sets its own look, and an option wins over it", async () => {
  const plainFile = await renderSvg("lane\n a API 表");
  const set = await renderSvg("set font shantell\nset style clean\nlane\n a API 表");
  assert.equal(set.svg, (await renderSvg("lane\n a API 表", { font: "shantell", style: "clean" })).svg);
  assert.equal((await renderSvg("set font shantell\nset style clean\nlane\n a API 表", { font: "klee", style: "sketch" })).svg, plainFile.svg);
  for (const font of TYPEFACES) for (const style of STYLES) await renderPng(source, { font, style, scale: 0.5 });
});

test("escapes markup in labels", async () => {
  const { svg } = await renderSvg('title <b> & "c"\nlane\n a <script>');
  assert.match(svg, /<title>&lt;b&gt; &amp; &quot;c&quot;<\/title>/);
  assert.doesNotMatch(svg, /<script/);
});

test("the PNG is the drawing at the asked scale", async () => {
  const { png, scene } = await renderPng(source, { scale: 1.5 });
  const data = Buffer.from(png);
  assert.equal(data.toString("latin1", 1, 4), "PNG");
  assert.equal(data.readUInt32BE(16), Math.ceil(scene.width * 1.5));
});

test("the CLI writes both files and prints them", () => {
  const file = join(dir, "a.renmen");
  writeFileSync(file, source);
  const run = cli(file);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, `${join(dir, "a.svg")}\n${join(dir, "a.png")}\n`);
  assert.ok(existsSync(join(dir, "a.svg")) && existsSync(join(dir, "a.png")));
});

test("the CLI stops on a mistake, names the line, and writes nothing", () => {
  const file = join(dir, "bad.renmen");
  writeFileSync(file, "lane\n a A\nedge a -> b");
  const run = cli(file);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /bad\.renmen: line 3: no node b/);
  assert.ok(!existsSync(join(dir, "bad.svg")));
  assert.match(cli(file, "--style", "neon").stderr, /--style must be sketch or rough or clean/);
});

test("--check lays out without writing", () => {
  const file = join(dir, "c.renmen");
  writeFileSync(file, source);
  assert.equal(cli(file, "--check").stdout, `${file}: ok\n`);
  assert.ok(!existsSync(join(dir, "c.svg")));
});

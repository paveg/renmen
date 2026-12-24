import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { renderPng, renderSvg } from "../src/index.ts";

const source = readFileSync(new URL("../examples/notify.ja.renmen", import.meta.url), "utf8");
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
  const [a, b] = [names((await renderSvg(source)).svg), names((await renderSvg(source, { style: "rough" })).svg)];
  assert.equal(a.size, 1);
  assert.ok(a.isDisjointFrom(b));
});

test("embeds no face for spaces alone", async () => {
  const { svg } = await renderSvg("lane\n a 表 `a` の");
  assert.equal(svg.match(/@font-face/g)?.length, 2);
});

test("a file sets its own style, and an option wins over it", async () => {
  const [bare, set] = ["lane\n a API 表", "set style rough\nlane\n a API 表"];
  const [sketch, rough] = [(await renderSvg(bare)).svg, (await renderSvg(set)).svg];
  assert.notEqual(sketch, rough);
  assert.equal(rough, (await renderSvg(bare, { style: "rough" })).svg);
  assert.equal(sketch, (await renderSvg(set, { style: "sketch" })).svg);
  await renderPng(source, { style: "rough", scale: 0.5 });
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
  assert.match(cli(file, "--style", "neon").stderr, /--style must be sketch or rough/);
});

test("--check lays out without writing", () => {
  const file = join(dir, "c.renmen");
  writeFileSync(file, source);
  assert.match(cli(file, "--check").stdout, /: ok, \d+ x \d+ px with text from \d+\.\d px, in a column 768 px wide\n$/);
  assert.ok(!existsSync(join(dir, "c.svg")));
});

test("a background follows the viewer, and the light and dark drawings can share a page", async () => {
  const { svg } = await renderSvg(source, { background: true });
  assert.equal(svg.match(/\.page\{fill:/g)?.length, 2);
  const [light, dark] = [await renderSvg(source, { mode: "light" }), await renderSvg(source, { mode: "dark" })].map(({ svg }) => /class="(\w+)"/.exec(svg)![1]);
  assert.notEqual(light, dark);
});

test("refuses a PNG too large to draw", async () => {
  await assert.rejects(renderPng(source, { scale: 1000 }), /too large; use a smaller scale/);
});

test("--background fills the SVG and leaves the PNG filled", () => {
  const file = join(dir, "bg.renmen");
  writeFileSync(file, source);
  const draw = (...flags: string[]) => {
    assert.equal(cli(file, ...flags).status, 0);
    return ["svg", "png"].map((type) => readFileSync(join(dir, `bg.${type}`)));
  };
  const [clear, png] = draw();
  const [filled, samePng] = draw("--background");
  assert.ok(!clear.includes('class="page"') && filled.includes('class="page"'));
  assert.ok(png.equals(samePng));
});

test("drawing makes no network call", () => {
  const guard = `import dgram from "node:dgram"; import dns from "node:dns"; import net from "node:net";
    const stop = () => process.exit(9);
    net.Socket.prototype.connect = dns.lookup = dgram.createSocket = stop;`;
  const guarded = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(guard)}`, ...args], { encoding: "utf8" });
  // The guard has to catch a call for its silence to mean anything.
  assert.equal(guarded("-e", 'fetch("http://127.0.0.1:59999")').status, 9);
  const file = join(dir, "net.renmen");
  writeFileSync(file, source);
  const run = guarded(new URL("../src/cli.ts", import.meta.url).pathname, file);
  assert.equal(run.status, 0, run.stderr);
});

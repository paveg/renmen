import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compose, parse, renderSvg } from "../src/index.ts";
import { ROLES } from "../src/theme.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const syntax = read("docs/syntax.md");

test("every example, in files and in the docs, renders without a warning", () => {
  const files = readdirSync(new URL("../examples", import.meta.url)).map((file) => read(`examples/${file}`));
  const blocks = [...syntax.matchAll(/```renmen\n(.*?)```/gs), ...read("README.md").matchAll(/```\n(title .*?)```/gs)].map((match) => match[1]);
  assert.ok(files.length >= 3 && blocks.length === 3);
  for (const source of [...files, ...blocks]) assert.deepEqual(compose(parse(source)).warnings, []);
});

test("the committed images are what their sources draw", async () => {
  for (const file of readdirSync(new URL("../examples", import.meta.url))) {
    const name = file.replace(".renmen", "");
    assert.equal(read(`docs/images/${name}.svg`), (await renderSvg(read(`examples/${file}`), { background: true })).svg, `run: node src/cli.ts examples/${file} --background --format svg -o docs/images/${name}`);
  }
  const { svg } = await renderSvg(read("examples/upload.renmen"), { style: "rough", background: true });
  assert.equal(read("docs/images/upload-rough.svg"), svg, "run: node src/cli.ts examples/upload.renmen --style rough --background --format svg -o docs/images/upload-rough");
});

test("the README opens with the text of the diagram it shows", () => {
  assert.ok(read("README.md").includes(read("examples/upload.renmen")));
});

test("the syntax lists every role, and the CLI prints it", () => {
  assert.deepEqual([...syntax.matchAll(/^\| `@(\w+)`/gm)].map((match) => match[1]), Object.keys(ROLES));
  const run = spawnSync(process.execPath, [new URL("../src/cli.ts", import.meta.url).pathname, "syntax"], { encoding: "utf8" });
  assert.equal(run.stdout, syntax);
});

test("the plugin states no version, so that each commit reaches those who installed it", () => {
  const plugin = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));
  assert.equal(plugin.version, undefined);
});

test("the plugin's command runs from source", () => {
  const run = spawnSync(fileURLToPath(new URL("../bin/renmen", import.meta.url)), ["syntax"], { encoding: "utf8" });
  assert.match(run.stdout, /^# renmen syntax/);
});

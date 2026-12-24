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
  for (const language of ["", ".ja"]) {
    const { svg } = await renderSvg(read(`examples/upload${language}.renmen`), { style: "rough", background: true });
    assert.equal(read(`docs/images/upload-rough${language}.svg`), svg, `run: node src/cli.ts examples/upload${language}.renmen --style rough --background --format svg -o docs/images/upload-rough${language}`);
  }
});

test("each README opens with the text of the diagram it shows", () => {
  for (const language of ["", ".ja"]) assert.ok(read(`README${language}.md`).includes(read(`examples/upload${language}.renmen`)));
});

test("every example is in both languages, with the same nodes and arrows", () => {
  const files = readdirSync(new URL("../examples", import.meta.url));
  const shape = (file: string) =>
    read(`examples/${file}`).split("\n").map((line) => (/^(edge|msg)/.test(line) ? line.replace(/ : .*?(?=( @\w+)?( ~)?$)/, "") : /^( +|actor )\w+/.exec(line)?.[0] ?? line.split(" ")[0]));
  for (const file of files.filter((name) => !name.endsWith(".ja.renmen"))) assert.deepEqual(shape(file.replace(".renmen", ".ja.renmen")), shape(file), file);
  assert.equal(files.filter((name) => name.endsWith(".ja.renmen")).length * 2, files.length);
});

test("the two READMEs have the same sections, images, options and commands, each in its language", () => {
  const [english, japanese] = [".en", ".ja"].map((language) => {
    const text = read(`README${language.replace(".en", "")}.md`);
    const all = (pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]);
    return { sections: all(/^(##) /gm).length, images: all(/!\[.*?\]\((.*?)\)/g).map((image) => image.replace(language, "")), options: all(/^\| `(--.*?)` \|/gm), code: all(/```\w*\n(.*?)```/gs).filter((code) => !code.startsWith("title ")).map((code) => code.replace(/ +#.*/g, "")) };
  });
  assert.deepEqual(japanese, english);
  for (const [, image] of read("README.ja.md").matchAll(/!\[.*?\]\((docs.*?)\)/g)) assert.match(image, /\.ja\.svg$/);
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

test("words as long as the skill allows stay readable", () => {
  const rows = read("skills/renmen/SKILL.md").matchAll(/^\| (.+?) \| (\d+) \| \d+ \|$/gm);
  const most = Object.fromEntries([...rows].map(([, what, japanese]) => [what, "漢".repeat(Number(japanese))]));
  const node = (id: string) => ` ${id} ${most["node label"]} | ${most["explanation after `\\|`"]}`;
  const lane = `lane ${most["`lane` heading"]}`;
  const flow = `title ${most["`title`"]}\nlead ${most["`lead`"]}\n${lane}\n${node("a")}\n${lane}\n${["b", "c", "d"].map(node).join("\n")}\n${lane}\n${node("e")}\n${lane}\n${node("f")}\nedge a -> b c d -> e -> f`;
  const sequence = (ids: string[], text: string) =>
    [...ids.map((id) => `actor ${id} 受付`), ...ids.slice(1).map((id, i) => `msg ${ids[i]} -> ${id} : ${text}`)].join("\n");
  const sources = [flow, sequence(["a", "b", "c", "d"], most["`msg` text, up to 4 actors"]), sequence(["a", "b", "c", "d", "e"], most["`msg` text, 5 actors"])];
  for (const source of sources) assert.ok(compose(parse(source)).smallest >= 13, source);
});

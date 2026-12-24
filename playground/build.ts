import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build, context, transform } from "esbuild";
import { Font } from "../src/font.ts";
import { renderSvg } from "../src/index.ts";
import { box } from "../src/pen.ts";
import { toPng } from "../src/png.ts";
import { setLines, widest, type Scene, type Shape } from "../src/scene.ts";
import { charsByFace, toSvg } from "../src/svg.ts";
import { wrap } from "../src/text.ts";
import { PAGE, ROLES, STYLES } from "../src/theme.ts";
import { COPY, EXAMPLES, type Example, type Lang } from "./copy.ts";
import { ink } from "./ink.ts";
import { OUTLINES_APART, partOf } from "./letters.ts";

const here = import.meta.dirname;
const root = `${here}/..`;
/** Under the name it has on GitHub Pages, so that a URL which only works at the root fails here too. */
const site = `${here}/dist/renmen`;
const read = (path: string) => readFileSync(path, "utf8");
const write = (name: string, data: string | Buffer) => writeFileSync(`${site}/${name}`, data);

rmSync(`${here}/dist`, { recursive: true, force: true });
mkdirSync(`${site}/fonts`, { recursive: true });

const { metafile } = await build({
  absWorkingDir: here,
  entryPoints: ["main.ts", "worker.ts"],
  outdir: site,
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "none",
  metafile: true,
  loader: { ".renmen": "text" },
  plugins: [{ name: "host", setup: ({ onResolve }) => onResolve({ filter: /^\.\/host\.ts$/ }, () => ({ path: `${here}/host.ts` })) }],
});

const color = (name: string, light: string, dark: string) => `--${name}:light-dark(${light},${dark});`;
const page = (["background", "ink", "sub", "panel", "edge", "rule"] as const).map((name) => color(name, PAGE.light[name], PAGE.dark[name]));
const roles = Object.entries(ROLES).flatMap(([role, { light, dark }]) => ["line", "fill", "text"].map((part, i) => color(`${role}-${part}`, light[i], dark[i])));
const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
const coded = (text: string) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>");
const exampleOf = (name: Example, lang: Lang) => `${root}/examples/${name}${lang === "ja" ? ".ja" : ""}.renmen`;

const word: Scene = { width: 0, height: 34, shapes: [] };
word.width = Math.ceil(widest(wrap("renmen", 30, "bold", 999), 30, "bold")) + 2;
setLines(word.shapes, wrap("renmen", 30, "bold", 999), 1, 0, { size: 30, leading: 30, weight: "bold", tone: "ink" });
write("wordmark.svg", toSvg(word, { title: "renmen", description: "", style: "sketch", mode: "auto", background: false, embedFonts: true }));

async function card(scene: Scene, headline: string): Promise<Uint8Array> {
  const [width, height, scale] = [800, 420, 1.5];
  const shapes: Shape[] = [];
  setLines(shapes, wrap("renmen", 32, "bold", width), 40, 28, { size: 32, leading: 38, weight: "bold", tone: "main" });
  setLines(shapes, wrap(headline, 20, "medium", width - 80), 40, 68, { size: 20, leading: 30, tone: "ink" });
  const shown: Scene = { width, height, shapes };
  const figure = toSvg(scene, { title: "", description: "", style: "sketch", mode: "light", background: false, embedFonts: false });
  const frame = toSvg(shown, { title: "", description: "", style: "sketch", mode: "light", background: true, embedFonts: false });
  const inner = figure.replace("<svg ", `<svg x="${(width - scene.width) / 2}" y="${112 + (height - 112 - scene.height) / 2}" `);
  const chars = charsByFace({ width, height, shapes: [...shapes, ...scene.shapes] });
  return toPng(frame.replace("</svg>", `${inner}</svg>`), chars, shown, scale);
}

const samples = STYLES.map((style) => {
  const { fill, line } = box({ form: "box", x: 3, y: 3, width: 40, height: 22 }, "h", style, false);
  return `<label><input type="radio" name="style" value="${style}" autocomplete="off"${style === "sketch" ? " checked" : ""}><span><svg viewBox="0 0 46 28" aria-hidden="true"><path d="${fill}" class="fill"/><path d="${line}"/></svg>${style[0].toUpperCase()}${style.slice(1)}</span></label>`;
}).join("\n");

const LANGUAGES = { en: "English", ja: "日本語" };
let first = "";
mkdirSync(`${site}/ja`);
for (const lang of ["en", "ja"] as const) {
  const { page: words, examples, roles: names } = COPY[lang];
  const base = lang === "en" ? "" : "../";
  const text = read(exampleOf("upload", lang));
  const { scene, svg } = await renderSvg(text);
  first += `:root:lang(${lang}){--width:${scene.width};--height:${scene.height}}`;
  write(`card.${lang}.png`, Buffer.from(await card(scene, words.headline)));
  write(`first.${lang}.svg`, svg);
  for (const name of EXAMPLES) write(`${name}.${lang}.svg`, (await renderSvg(read(exampleOf(name, lang)), { background: true })).svg);
  const values: Record<string, string> = {
    ...Object.fromEntries(Object.entries(words).map(([key, value]) => [key, coded(value)])),
    lang,
    locale: { en: "en_US", ja: "ja_JP" }[lang],
    root: base,
    path: lang === "en" ? "" : "ja/",
    site: "https://paveg.github.io/renmen/",
    wordWidth: `${word.width}`,
    wordHeight: `${word.height}`,
    figureWidth: `${scene.width}`,
    figureHeight: `${scene.height}`,
    figureTitle: escape(/^title (.*)/.exec(text)![1]),
    example: escape(text),
    ink: text.split("\n").map((line) => `<div>${ink(line).map(([kind, part]) => `<span class="${kind}">${escape(part)}</span>`).join("")}</div>`).join(""),
    styles: samples,
    languages: (["en", "ja"] as const)
      .map((other) => (other === lang ? `<span lang="${other}" aria-current="true">${LANGUAGES[other]}</span>` : `<a id="language" lang="${other}" hreflang="${other}" href="${other === "en" ? "../" : "ja/"}">${LANGUAGES[other]}</a>`))
      .join(""),
    roles: Object.keys(ROLES).map((role) => `<label title="${names[role]}"><input type="radio" name="role" value="${role}" autocomplete="off" aria-label="${names[role]}"><span class="${role}"></span></label>`).join(""),
    gallery: EXAMPLES.map((name) => `<li><button type="button" data-example="${name}"${name === "upload" ? ' aria-current="true"' : ""}><span class="thumb"><img src="${base}${name}.${lang}.svg" alt="" loading="lazy" fetchpriority="low"></span>${examples[name]}</button></li>`).join("\n"),
  };
  write(`${lang === "en" ? "" : "ja/"}index.html`, read(`${here}/index.html`).replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!Object.hasOwn(values, key)) throw new Error(`index.html asks for ${key}`);
    return values[key];
  }));
}
write("style.css", (await transform(`:root{${page.join("")}${roles.join("")}}${first}${read(`${here}/style.css`)}`, { loader: "css", minify: true })).code);

const { fill, line } = box({ form: "box", x: 3, y: 7, width: 26, height: 18 }, "icon", "sketch", false);
const { light, dark } = ROLES.main;
write("icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>path{fill:none;stroke:${light[0]};stroke-width:2.5}.f{fill:${light[1]};stroke:none}@media(prefers-color-scheme:dark){path{stroke:${dark[0]}}.f{fill:${dark[1]}}}</style><path d="${fill}" class="f"/><path d="${line}"/></svg>\n`);

function partsOfFont(file: string): [name: string, data: Buffer][] {
  const whole = readFileSync(`${root}/fonts/${file}`);
  if (!Object.values(OUTLINES_APART).includes(file)) return [[file, whole]];
  const font = new Font(whole);
  const chars = Array.from({ length: 0xffff }, (_, code) => String.fromCharCode(code)).filter((char) => font.advance(char) !== null);
  const outlines = (["common", "rare"] as const).map((part) => {
    const data = Buffer.alloc(whole.length);
    whole.subarray = (from = 0, to = whole.length) => {
      whole.copy(data, from, from, to);
      return Buffer.prototype.subarray.call(whole, from, to);
    };
    font.ttf(chars.filter((char) => partOf(char) === part).join(""));
    return [`${file}.${part}`, data] as [string, Buffer];
  });
  const rest = Buffer.from(whole);
  const [at, length] = tableAt(whole, "glyf");
  rest.fill(0, at, at + length);
  return [[file, rest], ...outlines];
}
function tableAt(font: Buffer, tag: string): [at: number, length: number] {
  const entry = 12 + 16 * Array.from({ length: font.readUInt16BE(4) }, (_, i) => font.toString("latin1", 12 + i * 16, 16 + i * 16)).indexOf(tag);
  return [font.readUInt32BE(entry + 8), font.readUInt32BE(entry + 12)];
}

const licenses = [`renmen\n\n${read(`${root}/LICENSE`)}`];
for (const file of readdirSync(`${root}/fonts`)) {
  if (file.endsWith(".ttf")) for (const [name, data] of partsOfFont(file)) write(`fonts/${name}.gz`, gzipSync(data, { level: 9 }));
  else licenses.push(`${file}\n\n${read(`${root}/fonts/${file}`)}`);
}
const bundled = Object.values(metafile.outputs).flatMap(({ inputs }) => Object.keys(inputs).filter((path) => inputs[path].bytesInOutput > 0));
for (const path of new Set(bundled.flatMap((input) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(input) ?? []))) {
  const { name, version, license } = JSON.parse(read(`${here}/${path}/package.json`)) as Record<string, string>;
  const own = readdirSync(`${here}/${path}`).find((file) => /^licen[cs]e/i.test(file));
  // BudouX has no copy of its license, Apache-2.0, in its package. TypeScript is under the same one.
  if (!own && license !== "Apache-2.0") throw new Error(`${name} has no license file`);
  licenses.push(`${name} ${version} (${license})\n\n${read(own ? `${here}/${path}/${own}` : `${root}/node_modules/typescript/LICENSE`)}`);
}
write("licenses.txt", licenses.join(`\n\n${"=".repeat(80)}\n\n`));

if (process.argv.includes("--serve")) {
  const { serve } = await context({});
  await serve({ servedir: `${here}/dist`, host: "127.0.0.1", port: 4173 });
  console.log("http://127.0.0.1:4173/renmen/");
}

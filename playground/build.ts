import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build, context, transform } from "esbuild";
import { box } from "../src/pen.ts";
import { PAGE, ROLES } from "../src/theme.ts";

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
write("style.css", (await transform(`:root{${page.join("")}${roles.join("")}}${read(`${here}/style.css`)}`, { loader: "css", minify: true })).code);

const example = read(`${root}/examples/upload.ja.renmen`);
write("index.html", read(`${here}/index.html`).replace("{{example}}", () => example.replaceAll("&", "&amp;").replaceAll("<", "&lt;")));
cpSync(`${root}/docs/images/upload.ja.svg`, `${site}/first.svg`);

const { fill, line } = box({ form: "box", x: 3, y: 7, width: 26, height: 18 }, "icon", "sketch", false);
const { light, dark } = ROLES.main;
write("icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>path{fill:none;stroke:${light[0]};stroke-width:2.5}.f{fill:${light[1]};stroke:none}@media(prefers-color-scheme:dark){path{stroke:${dark[0]}}.f{fill:${dark[1]}}}</style><path d="${fill}" class="f"/><path d="${line}"/></svg>\n`);

const licenses = [`renmen\n\n${read(`${root}/LICENSE`)}`];
for (const file of readdirSync(`${root}/fonts`)) {
  if (file.endsWith(".ttf")) write(`fonts/${file}.gz`, gzipSync(readFileSync(`${root}/fonts/${file}`), { level: 9 }));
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

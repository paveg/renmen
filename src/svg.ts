import { createHash } from "node:crypto";
import subsetFont from "subset-font";
import { FONTS, type Face } from "./font.ts";
import { box, polyline } from "./pen.ts";
import type { Scene, Shape } from "./scene.ts";
import { faceOf, sizeOf, widthOf } from "./text.ts";
import { colors, PAGE, type Mode, type Style } from "./theme.ts";

const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
const round = (value: number) => Number(value.toFixed(1));
const HEADS = { right: "l-8 -4.5v9z", left: "l8 -4.5v9z", down: "l-4.5 -8h9z", up: "l-4.5 8h9z" };

function draw(shape: Shape, style: Style): string {
  switch (shape.type) {
    case "text": {
      const { line, size, weight, tone, centered } = shape;
      let x = shape.x - (centered ? widthOf(line, size, weight) / 2 : 0);
      return line
        .map((run) => {
          const face = faceOf(run, weight);
          const lone = centered && line.length === 1;
          const place = lone ? `x="${round(shape.x)}" text-anchor="middle"` : `x="${round(x)}"`;
          x += widthOf([run], size, weight);
          const kind = face === "medium" ? "" : ` ${face}`;
          return `<text ${place} y="${round(shape.y)}" font-size="${round(sizeOf(run, size))}" class="t-${tone}${kind}" xml:space="preserve">${escape(run.text)}</text>`;
        })
        .join("");
    }
    case "box": {
      const { fill, line } = box(shape.x, shape.y, shape.width, shape.height, shape.key, style, shape.dashed);
      const dash = shape.dashed ? " dash" : "";
      if (fill === line) return `<path d="${fill}" class="f-${shape.role} s-${shape.role} b${dash}"/>`;
      return `<path d="${fill}" class="f-${shape.role}"/><path d="${line}" class="s-${shape.role} l b${dash}"/>`;
    }
    case "panel":
      return `<rect x="${round(shape.x)}" y="${round(shape.y)}" width="${round(shape.width)}" height="${round(shape.height)}" rx="10" class="panel"/>`;
    case "frame":
      return `<path d="${box(shape.x, shape.y, shape.width, shape.height, shape.key, style, true).line}" class="s-mute l frame"/>`;
    case "stroke": {
      const role = shape.role === "rule" ? "rule" : `s-${shape.role}`;
      return `<path d="${polyline(shape.points, shape.key, style)}" class="${role} l${shape.dashed ? " dash" : ""}"/>`;
    }
    case "head":
      return `<path d="M${round(shape.at[0])} ${round(shape.at[1])}${HEADS[shape.to]}" class="h-${shape.role}"/>`;
  }
}

function charsByFace(scene: Scene): Map<Face, string> {
  const used = new Map<Face, Set<string>>();
  for (const shape of scene.shapes) {
    if (shape.type !== "text") continue;
    for (const run of shape.line) {
      const face = faceOf(run, shape.weight);
      if (!used.has(face)) used.set(face, new Set());
      for (const char of run.text) used.get(face)!.add(char);
    }
  }
  return new Map([...used].map(([face, chars]) => [face, [...chars].sort().join("")]));
}

export interface SvgOptions {
  title: string;
  description: string;
  style: Style;
  /** One mode, or both with the viewer's preference deciding. */
  mode: Mode | "auto";
  background: boolean;
  embedFonts: boolean;
}

export async function toSvg(scene: Scene, options: SvgOptions): Promise<string> {
  const { width, height } = scene;
  const body = scene.shapes.map((shape) => draw(shape, options.style)).join("");
  // Class and font names carry a hash of the drawing, so several can be inlined in one page.
  const id = `rm${createHash("sha256").update(body).digest("hex").slice(0, 8)}`;
  const scoped = (css: string) => css.replace(/(^|\})(?=\.)/g, `$1.${id} `);

  let fonts = "";
  let [text, code] = ["", ""];
  if (options.embedFonts) {
    const faces = await Promise.all(
      [...charsByFace(scene)].map(async ([face, chars]) => {
        const data = await subsetFont(FONTS[face].data, chars, { targetFormat: "woff2", noLayoutClosure: true });
        const family = face === "code" ? `${id}c` : id;
        return `@font-face{font-family:${family};font-weight:${face === "bold" ? 700 : 500};src:url(data:font/woff2;base64,${Buffer.from(data).toString("base64")})}`;
      }),
    );
    fonts = faces.join("");
    [text, code] = [`${id},`, `${id}c,`];
  }
  const css =
    fonts +
    `.${id} text{font-family:${text}"Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif;font-weight:500}` +
    scoped(`.bold{font-weight:700}.code{font-family:${code}"M PLUS 1 Code",monospace}.l{fill:none;stroke-width:1.5;stroke-linecap:round}.b{stroke-width:1.3}.rule{stroke-width:1}.dash{stroke-dasharray:5 4}.frame{stroke-width:1.2;stroke-dasharray:2 5}`) +
    (options.mode === "auto" ? `${scoped(colors("light"))}@media(prefers-color-scheme:dark){${scoped(colors("dark"))}}` : scoped(colors(options.mode)));
  const mode = options.mode === "auto" ? "light" : options.mode;
  const page = options.background ? `<rect width="${width}" height="${height}" fill="${PAGE[mode].background}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="${id}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">` +
    `<title>${escape(options.title)}</title>${options.description ? `<desc>${escape(options.description)}</desc>` : ""}` +
    `<style>${css}</style>${page}${body}</svg>\n`
  );
}

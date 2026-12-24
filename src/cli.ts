#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { compose, KEY_PLACES, parse, pngOf, STYLES, svgOf, type Direction, type Mode } from "./index.ts";

const HELP = `usage: renmen <file.renmen> [options]
       renmen syntax

Draw a text file as an SVG, and as a PNG to look at. Prints the files it writes, and the size they are shown at on stderr.
"renmen syntax" prints how to write one.

  -o, --output <path>    output path without its extension (default: next to the input)
      --format <list>    svg, png or svg,png (default svg,png)
      --fit <px>         width of the column it will be shown in (default 768)
      --direction <way>  auto, right or down (default auto: whichever keeps text largest at --fit)
      --style <name>     sketch, or rough for a looser hand (default sketch)
      --legend <place>   auto or below (default auto: inside a loop that has room, else below)
      --mode <name>      light or dark, for the PNG (default light; the SVG follows the viewer)
      --background       fill the SVG behind the diagram, for a page that stays white when the viewer is in dark mode
      --scale <n>        PNG pixels per px (default 2)
      --check            write nothing; print the size it would be shown at
  -h, --help

A file can set its own style and legend; these options win over it.
Mistakes in the file are all listed with their line numbers, with exit code 1. Text that would be too
small to read at --fit is a warning.`;

function fail(message: string): never {
  console.error(`renmen: ${message}`);
  process.exit(1);
}

function choice<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  return allowed.find((option) => option === value) ?? fail(`--${name} must be ${allowed.join(" or ")}, not "${value}"`);
}
function positive(name: string, value: string): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fail(`--${name} must be a positive number, not "${value}"`);
}

function args() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        output: { type: "string", short: "o" },
        format: { type: "string", default: "svg,png" },
        fit: { type: "string", default: "768" },
        direction: { type: "string", default: "auto" },
        style: { type: "string" },
        legend: { type: "string" },
        mode: { type: "string", default: "light" },
        background: { type: "boolean" },
        scale: { type: "string", default: "2" },
        check: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    return fail(`${(error as Error).message}\n\n${HELP}`);
  }
}

const { values, positionals } = args();
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (positionals.length !== 1) fail(`give one file\n\n${HELP}`);
const [input] = positionals;
if (input === "syntax") {
  process.stdout.write(readFileSync(new URL("../docs/syntax.md", import.meta.url)));
  process.exit(0);
}
const options = {
  fit: positive("fit", values.fit),
  direction: choice<Direction | "auto">("direction", values.direction, ["auto", "right", "down"]),
  style: values.style === undefined ? undefined : choice("style", values.style, STYLES),
  legend: values.legend === undefined ? undefined : choice("legend", values.legend, KEY_PLACES),
  ...(values.background && { background: true }),
};
const mode = choice<Mode>("mode", values.mode, ["light", "dark"]);
const scale = positive("scale", values.scale);
const formats = values.format.split(",").map((format) => choice("format", format.trim(), ["svg", "png"]));

try {
  const diagram = parse(readFileSync(input, "utf8"));
  const composition = compose(diagram, options);
  for (const warning of composition.warnings) console.error(`renmen: warning: ${warning}`);
  const { scene, smallest } = composition;
  const shown = Math.min(1, options.fit / scene.width);
  const size = `${Math.round(scene.width * shown)} x ${Math.round(scene.height * shown)} px with text from ${smallest.toFixed(1)} px, in a column ${options.fit} px wide`;
  if (values.check) {
    console.log(`${input}: ok, ${size}`);
  } else {
    const output = values.output ?? input.replace(/\.renmen$/, "");
    for (const format of new Set(formats)) {
      const data = format === "svg" ? svgOf(diagram, composition, options) : await pngOf(diagram, composition, { ...options, mode, scale });
      writeFileSync(`${output}.${format}`, data);
      console.log(`${output}.${format}`);
    }
    console.error(`renmen: ${size}`);
  }
} catch (error) {
  const [first, ...rest] = (error as Error).message.split("\n");
  fail([`${input}: ${first}`, ...rest.map((line) => `renmen: ${input}: ${line}`)].join("\n"));
}

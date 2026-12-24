#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { compose, KEY_PLACES, parse, renderPng, renderSvg, STYLES, TYPEFACES, type Direction, type Mode } from "./index.ts";

const HELP = `usage: renmen <file.renmen> [options]
       renmen syntax

Draw a text file as an SVG, and as a PNG to look at. Prints the files it writes.
"renmen syntax" prints how to write one.

  -o, --output <path>    output path without its extension (default: next to the input)
      --format <list>    svg, png or svg,png (default svg,png)
      --fit <px>         width of the column it will be shown in (default 768)
      --direction <way>  auto, right or down (default auto: whichever keeps text largest at --fit)
      --style <name>     sketch, rough or clean lines (default sketch)
      --font <name>      klee, or shantell or yomogi for a looser hand (default klee)
      --legend <place>   auto or below (default auto: inside a loop that has room, else below)
      --mode <name>      light or dark, for the PNG (default light; the SVG follows the viewer)
      --scale <n>        PNG pixels per px (default 2)
      --check            read and lay out only; write nothing
  -h, --help

A file can set its own style, font and legend; these options win over it.
A mistake in the file stops it with the line number and exit code 1. Text that would be too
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
        font: { type: "string" },
        legend: { type: "string" },
        mode: { type: "string", default: "light" },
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
  font: values.font === undefined ? undefined : choice("font", values.font, TYPEFACES),
  legend: values.legend === undefined ? undefined : choice("legend", values.legend, KEY_PLACES),
};
const mode = choice<Mode>("mode", values.mode, ["light", "dark"]);
const scale = positive("scale", values.scale);
const formats = values.format.split(",").map((format) => choice("format", format.trim(), ["svg", "png"]));

try {
  const source = readFileSync(input, "utf8");
  const { warnings } = compose(parse(source), options);
  for (const warning of warnings) console.error(`renmen: warning: ${warning}`);
  if (values.check) {
    console.log(`${input}: ok`);
  } else {
    const output = values.output ?? input.replace(/\.renmen$/, "");
    for (const format of new Set(formats)) {
      const data = format === "svg" ? (await renderSvg(source, options)).svg : (await renderPng(source, { ...options, mode, scale })).png;
      writeFileSync(`${output}.${format}`, data);
      console.log(`${output}.${format}`);
    }
  }
} catch (error) {
  fail(`${input}: ${(error as Error).message}`);
}

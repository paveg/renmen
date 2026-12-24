<div align="center">

# renmen

**Diagrams that [Claude Code](https://code.claude.com) can write and you would put in a blog post.**<br>
Text in, one self-contained hand-drawn SVG out, in Japanese or English.

[![npm](https://img.shields.io/npm/v/renmen)](https://www.npmjs.com/package/renmen)
[![CI](https://github.com/paveg/renmen/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/renmen/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English · [日本語](README.ja.md)

[Install](#install) · [Quick start](#quick-start) · [What it draws](#what-it-draws) ·
[Options](#options) · [Library](#use-it-from-code) · [Limits](#limits) · [Syntax](docs/syntax.md)

![The app posts an image to the API, which queues it; a worker converts it, and after three failures it is set aside](docs/images/upload.svg)

</div>

## Why renmen

An agent is good at saying what connects to what, and bad at placing boxes by coordinates. So a
renmen file holds only the relations: renmen sizes the boxes, breaks the lines of text and routes
the arrows. It is built to be used from Claude Code and other coding agents; people can write it by
hand too.

|  |  |
| --- | --- |
| 🤖 **Made for agents** | A diagram is a dozen lines. Every mistake is listed at once with its line, and each run writes a PNG to look at. |
| 🇯🇵 **Readable Japanese** | Lines break between phrases (文節), and Japanese and Latin letters come from fonts that match. [An example](docs/images/checkout.ja.svg). |
| 🖋️ **Hand-drawn, still legible** | Two styles, `sketch` and `rough`, and a warning when text gets too small for your column. |
| 📦 **One file to publish** | The SVG carries the characters it uses and both light and dark colors. No web font, no script. |
| 🔒 **Nothing leaves your machine** | Drawing makes no network calls, and the SVG loads nothing from elsewhere. |
| ⚡ **No browser** | About 60 ms to SVG and 240 ms to PNG for [a cloud diagram](examples/cloud.renmen), process start included (Apple M3, Node 26). |
| 🔁 **Repeatable** | The same text gives the same bytes, so a diff of the SVG means the diagram changed. |

The name is 連綿 (*renmen*): in Japanese calligraphy, letting one character flow into the next
without lifting the brush.

## Install

To try it without installing anything, edit a diagram in the [playground](https://paveg.github.io/renmen/) (the page is in Japanese).

In Claude Code, the plugin brings both the command and a skill that writes, renders and checks the
diagram:

```
/plugin marketplace add paveg/renmen
/plugin install renmen@renmen
```

For a shell, or another agent (give it [`skills/renmen/SKILL.md`](skills/renmen/SKILL.md)):

```sh
npm install -g renmen
```

With Nix, run it without installing, or add it to your profile. The flake also has an overlay
(`overlays.default`):

```sh
nix run github:paveg/renmen -- upload.renmen
nix profile add github:paveg/renmen
```

| Requirement | Version |
| --- | --- |
| Node.js | `>=22.18` (CI runs 24) |
| npm | needed by the plugin, which installs its dependencies with it |

## Quick start

In Claude Code, ask for a diagram: "draw how sign-in works", 「この構成を図にして」.

By hand, this is the whole source of the diagram at the top:

```
title Uploads never wait for conversion
lane
  app App [person]
lane
  api Image API | `POST /images`
lane
  queue Queue | `image.created` @main
lane
  worker Convert | WebP in 3 sizes @main
  dlq Set aside | after 3 failures @bad
edge app -> api
edge api -> queue -> worker @main
edge queue -> dlq @bad ~
```

```sh
renmen upload.renmen   # writes upload.svg and upload.png next to it
renmen syntax          # prints everything a file can say
```

## What it draws

| | |
|---|---|
| **Architecture**, with boundaries around layers and services | **Sequence**, with a frame around each outcome |
| ![A cloud architecture](docs/images/cloud.svg) | ![Signing in with a link sent by mail](docs/images/signin.svg) |
| **Flow**, with labels, several entries and exits | **The `rough` style**, on the diagram at the top |
| ![An order takes stock only after the payment is settled](docs/images/checkout.svg) | ![The upload diagram drawn in a looser hand](docs/images/upload-rough.svg) |

The sources are in [`examples/`](examples/), and the syntax is in [`docs/syntax.md`](docs/syntax.md).

## Options

| Option | What it does |
| --- | --- |
| `--fit <px>` | Width of the column it will be shown in (default 768). The one that matters most: renmen lays the diagram out rightward and downward, and keeps the shortest one whose text stays near full size at that width. |
| `--style <name>` | `sketch` (default) or `rough`. A file can say it too: `set style rough`. |
| `--background` | Fills the space behind the SVG, which is otherwise transparent. |
| `--mode <name>` | `light` or `dark`, for the PNG. The SVG follows the viewer. |
| `--check` | Writes nothing; prints the size it would be shown at. |

`renmen --help` lists the rest.

## Use it from code

```ts
import { renderPng, renderSvg } from "renmen";

const { svg, warnings } = await renderSvg(source, { fit: 720 });
const { png } = await renderPng(source, { mode: "dark", scale: 2 });
```

A mistake in the source throws a `ParseError` whose `problems` each have a `line` and a `message`.

## Put it on a page

Use `<img>`. The SVG carries the characters it uses and both color modes, so it needs no web font and follows `prefers-color-scheme`. In Chrome it also follows the `color-scheme` of the page around it, so a site with its own dark-mode switch needs only `color-scheme: dark` on the dark side. Safari and Firefox are untested.

A page that stays white for viewers in dark mode, such as a README on npm, needs `--background`: it fills the space behind the diagram, which is otherwise transparent. The diagrams here are drawn with it.

## Limits

- Text widths ignore kerning.
- The fonts have no emoji; renmen stops and names the line and the character.
- A `group` frames nodes of one lane, and a `zone` frames whole lanes; frames of one kind do not nest.
- A diagram with many lanes *and* many nodes per lane fits no narrow column. The warning means: split it.

## How it works

![The author writes relations; renmen parses, lays out and draws them; Claude reads the PNG and rewrites the text](docs/images/architecture.svg)

`parse` reads the text, a layout in `src/layout/` turns it into a `Scene` of positioned shapes, and `svg` draws any scene in either style. A new kind of diagram is a new layout.

## Documentation

- [Syntax](docs/syntax.md): everything a file can say, also printed by `renmen syntax`
- [Skill](skills/renmen/SKILL.md): how an agent plans, draws and checks a diagram
- [Examples](examples/): the sources of the diagrams on this page, and more

## Thanks

The hand-drawn look is inspired by [Excalidraw](https://excalidraw.com). renmen shares no code or fonts with it. Japanese line breaks come from [BudouX](https://github.com/google/budoux), and PNGs from [resvg](https://github.com/linebender/resvg).

## License

[MIT](LICENSE). The fonts in `fonts/` are under the SIL Open Font License: [Kiwi Maru](fonts/OFL-KiwiMaru.txt), cut down to the characters of Windows-31J and common symbols, with narrower punctuation and a few symbols from [Klee One](fonts/OFL-KleeOne.txt); [Yomogi](fonts/OFL-Yomogi.txt), cut down to JIS level 1 and common symbols; [Shantell Sans](fonts/OFL-ShantellSans.txt), cut down to two weights and Latin, with a Z redrawn so that it does not read as 2; and [M PLUS 1 Code](fonts/OFL-MPLUS1Code.txt), cut down to weight 500 and Latin. Each SVG embeds only the characters it uses.

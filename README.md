# renmen

> **renmen** (連綿): in Japanese calligraphy, letting one character flow into the next without lifting the brush.

Diagrams that Claude Code can write and you would put in a blog post. Text in, one self-contained SVG out, in Japanese or English.

![The app posts an image to the API, which queues it; a worker converts it, and after three failures it is set aside](docs/images/upload.svg)

This is the whole source of that diagram:

```
title 変換が遅れても、アップロードは待たせない
lane
  app アプリ [person]
lane
  api 画像 API | `POST /images`
lane
  queue キュー | `image.created` @main
lane
  worker 変換 | WebP を3サイズ @main
  dlq 退避 | 3回失敗したら @bad
edge app -> api
edge api -> queue -> worker @main
edge queue -> dlq @bad ~
```

There are no coordinates, sizes or colors in it. You, or more often an agent, write what connects to what. renmen sizes the boxes, breaks Japanese lines between phrases (文節), and routes the lines.

## Made for agents

renmen is built to be used from Claude Code and other coding agents:

- **Little to write, little to get wrong.** A diagram is a dozen lines about relations, not a page of JSON about positions.
- **Errors that can be acted on.** Every mistake in a file is listed at once, each with its line and usually its fix.
- **The syntax is in the tool.** `renmen syntax` prints all of it.
- **A picture to check.** Each run also writes a PNG for the agent to look at, and prints the size the diagram is shown at, with a warning when its text gets too small.
- **Repeatable.** The same text gives the same bytes, so a diff of the SVG means the diagram changed.

People can write it by hand too; it is only text.

## Use it from Claude Code

```
/plugin marketplace add paveg/renmen
/plugin install renmen@renmen
```

Then ask for a diagram: "draw how sign-in works", 「この構成を図にして」. The plugin brings the command and a skill that writes the file, renders it, looks at the PNG and fixes it. It needs Node.js 22.18 or later and npm.

For another agent, install the command as below and give it [`skills/renmen/SKILL.md`](skills/renmen/SKILL.md).

## What it draws

| | |
|---|---|
| **Architecture**, with boundaries around layers and services | **Sequence**, with a frame around each outcome |
| ![A cloud architecture](docs/images/cloud.svg) | ![Signing in with a link sent by mail](docs/images/signin.svg) |
| **Flow**, with labels, several entries and exits | **The same, in the `rough` style** |
| ![An order takes stock only after the payment is settled](docs/images/checkout.svg) | ![The upload diagram drawn in a looser hand](docs/images/upload-rough.svg) |

Two styles, `sketch` (the default) and `rough`, differ in both lines and letters. A file picks one with `set style rough`. The sources are in [`examples/`](examples/), and the syntax is in [`docs/syntax.md`](docs/syntax.md).

## Use it from a shell

```bash
npm install -g renmen
renmen diagram.renmen
```

This writes `diagram.svg` and `diagram.png` next to the input. `--fit <px>` is the option that matters most: the width of the column the diagram will be shown in (default 768). renmen lays the diagram out rightward and downward, and keeps the shortest one whose text stays near full size at that width. `--help` lists the rest.

No browser starts, so a run is quick: [`examples/cloud.renmen`](examples/cloud.renmen) takes about 60 ms to SVG and 240 ms to PNG, process start included (Apple M3, Node 26, median of 11 runs).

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

## Thanks

The hand-drawn look is inspired by [Excalidraw](https://excalidraw.com). renmen shares no code or fonts with it. Japanese line breaks come from [BudouX](https://github.com/google/budoux), and PNGs from [resvg](https://github.com/linebender/resvg).

## Licenses

The code is MIT. The fonts in `fonts/` are under the SIL Open Font License: [Klee One](fonts/OFL-KleeOne.txt), cut down to the characters of Windows-31J and common symbols; [Yomogi](fonts/OFL-Yomogi.txt), cut down to JIS level 1 and common symbols; [Shantell Sans](fonts/OFL-ShantellSans.txt), cut down to two weights and Latin; and [M PLUS 1 Code](fonts/OFL-MPLUS1Code.txt), cut down to weight 500 and Latin. Each SVG embeds only the characters it uses.

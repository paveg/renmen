# renmen

> **renmen** (連綿): in Japanese calligraphy, letting one character flow into the next without lifting the brush.

Text to diagrams for Japanese and English docs. You write what connects to what; renmen sizes the boxes, breaks Japanese lines between phrases, routes the lines, and writes one self-contained SVG and a PNG. It starts no browser and loads nothing from the network.

![Four senders call notify.send, which picks a destination](docs/images/notify.svg)

```
title 通知は1つの入口に集める
lane 送り手
  billing 請求 | 支払いの失敗
  deploy デプロイ | 成功と失敗
lane 入口
  send `notify.send` | 重さ・話題・本文を受け取る @main
edge billing deploy -> send @main
```

## Use

Needs Node.js 22.18 or later. Not on npm yet.

```bash
npm ci --ignore-scripts && npm run build
node dist/cli.js diagram.renmen
```

This writes `diagram.svg` and `diagram.png` next to the input. `--help` lists the options. The ones that matter most:

- `--fit <px>`: the width of the column the diagram will be shown in (default 768). renmen lays the diagram out rightward and downward and keeps the shortest one whose text stays near full size at that width. It warns when the smallest text would drop below 11px.
- `--style sketch|rough|clean`: hand-drawn lines (the default), looser ones, or plain ones.
- `--font klee|shantell|yomogi`: Klee One throughout (the default), Shantell Sans for Latin, or that with Yomogi for Japanese.

A file can set these for itself: `set style rough`, `set font shantell`.

## Write a diagram

[`docs/syntax.md`](docs/syntax.md) has the whole syntax; `renmen syntax` prints it. More in [`examples/`](examples/): a [cloud architecture](docs/images/cloud.svg), a [sequence](docs/images/offline.svg), and a [flow with labels](docs/images/checkout.svg).

## Use it from Claude Code

This repository is also a plugin with one skill, which writes the file, renders it, and reads the PNG to fix it. It needs `renmen` on your PATH.

```
/plugin marketplace add paveg/renmen
/plugin install renmen@renmen
```

## Put it on a page

Use `<img>`. The SVG has both color modes and follows `prefers-color-scheme`. In Chrome it also follows the `color-scheme` of the page around it, so a site with its own dark-mode switch needs only `color-scheme: dark` on the dark side. Safari and Firefox are untested.

## Limits

- Text widths ignore kerning.
- The fonts have no emoji; renmen stops and names the character.
- A `group` frames nodes of one lane, and a `zone` frames whole lanes; frames of one kind do not nest.
- A diagram with many lanes *and* many nodes per lane fits no narrow column. The warning means: split it.

## How it works

![The author writes relations; renmen parses, lays out and draws them; Claude reads the PNG and rewrites the text](docs/images/architecture.svg)

Drawn by renmen from [`examples/architecture.renmen`](examples/architecture.renmen).

`parse` reads the text, a layout in `src/layout/` turns it into a `Scene` of positioned shapes, and `svg` draws any scene in either style. A new kind of diagram is a new layout.

## Licenses

The code is MIT. The fonts in `fonts/` are under the SIL Open Font License: [Klee One](fonts/OFL-KleeOne.txt); [Yomogi](fonts/OFL-Yomogi.txt); [Shantell Sans](fonts/OFL-ShantellSans.txt), cut down to two weights and Latin; and [M PLUS 1 Code](fonts/OFL-MPLUS1Code.txt) cut down to weight 500 and Latin. Each SVG embeds only the characters it uses.

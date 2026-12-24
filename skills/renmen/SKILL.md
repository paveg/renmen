---
name: renmen
description: >-
  Draw a diagram for a doc or blog post from a few lines of text with the renmen CLI, as SVG and PNG, in Japanese or English. Use when the user asks for a diagram, flowchart, architecture or sequence diagram, or to replace a Mermaid diagram with a better-looking one ("図にして", "構成図", "フロー図", "シーケンス図", "ダイアグラムを作って"). Not for charts of data.
---

# renmen

Write a `.renmen` file, render it, look at the PNG, and fix the text until it reads well. renmen decides sizes, positions, line breaks, colors and fonts; you decide what the diagram says.

The plugin puts `renmen` on the PATH of the Bash tool. If it is not there, write the file, say that it was not rendered, and point to https://github.com/paveg/renmen. Do not install it unasked.

## Workflow

1. **Find the claim.** Finish the sentence "this diagram shows that …" and make it the `title`. If you cannot, the reader needs prose or a table instead.
2. **Get the facts.** For a real system, read the code, config or docs first and use the real names of components, events and endpoints. Never invent one.
3. **Pick the kind.** Stages, structure, fan-in and fan-out: a flow. System architecture: a flow with one lane per layer, a `zone` around the layers inside a boundary (a VPC, a cluster, your own system), and a `group` around nodes inside one machine or service. A loop: two rows of nodes, joined within the end lanes. Who calls whom, in what order: a sequence, with `when` around the messages of each outcome.
4. **Read the syntax:** `renmen syntax`.
5. **Write and render:** `renmen diagram.renmen --fit <width of the page's text column in px>` (768 if unknown). It lists every mistake with its line, or writes the files and prints the size they are shown at. Aim for text of 13 px or more first, and then for a height under about 1.3 times the column. Text shrinks when the diagram is wider than the column, so take nodes out of the fullest lane or shorten its words. To compare variants without writing files, add `--check`.
6. **Read the PNG**, fix the text, and render again. Finish only after reading the PNG of the final file.

## What makes it good

- One claim per diagram. About 12 nodes is plenty; past that, draw an overview and a detail.
- A label is a name, not a sentence. Put the evidence after `|`: a payload, a limit, an endpoint.
- Roles carry meaning. Leave most nodes unmarked, and give `@main` only to the path the title is about.
- Label an edge only when the arrow alone does not say what passes along it.
- Use one language throughout, the page's own. Identifiers stay as they are, in backticks.

## How long the words may be

Up to these lengths, text stays on one or two lines and at a readable size in a column of 768 px. Count characters; for a narrower column, cut in proportion.

| Text | Japanese | English |
|---|---|---|
| `title` | 26 | 50 |
| `lead` | 42 | 84 |
| `lane` heading | 6 | 11 |
| node label | 8 | 15 |
| explanation after `\|` | 12 | 24 |
| `edge` label | 8 | 16 |
| `msg` text, up to 4 actors | 12 | 24 |
| `msg` text, 5 actors | 8 | 16 |

A flow of 4 lanes or more holds 3 nodes in a lane at these lengths, and 4 when labels keep to 6 Japanese characters and explanations to 8. Shorten by dropping what the reader already knows: 「注文を受け付ける処理」 is 「注文受付」. What still does not fit belongs in the prose around the diagram.

## When it looks wrong

| You see | Change |
|---|---|
| a warning that text is too small | split the diagram, or move nodes so fewer share a lane; do not raise `--fit` past the real column |
| a shape that does not suit the page | force it with `--direction right` or `--direction down` |
| boxes crowded with text | move explanations out with `\|\|`, which works with `--direction right` |
| a diagram much taller than wide | put the next step in the same lane instead of a new one; past 4 decisions, draw two diagrams |
| lines crossing | reorder the nodes within a lane, or move one to another lane |
| an arrow running back past everything | put the node it leaves near the node it returns to, or drop it if the title does not need it |
| a tangle around one node | give the edges one role so they join, or drop the minor ones |
| a label breaking badly | shorten it; `\n` only as a last resort |

## Put it on the page

Commit the `.renmen` file next to the SVG. Use `<img>` or a Markdown image, with alt text that says what the diagram says. The SVG carries light and dark colors itself, so add no filter. For a page that stays white in dark mode, such as a README on npm, render with `--background`.
`set style rough` in the file gives a looser hand; use it for a draft or a casual post, or if the project's other diagrams look that way.

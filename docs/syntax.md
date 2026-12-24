# renmen syntax

One statement per line. A line that starts with `#` is a comment. A file holds one kind of diagram.

## Any diagram

    title  the claim the diagram makes
    lead   one sentence under it

- Backticks set an identifier in the code face: `POST /orders`.
- `\n` breaks a line at that point. Leave the rest to renmen, which breaks Japanese between phrases.
- The fonts have no emoji.

## Flow: lanes, nodes, edges

    lane heading | note        the next stage; end with ~ to shade it
      id label | explanation   a node in that lane (indented)
    edge a b -> c d : label    a line from each on the left to each on the right
    zone label                 a boundary around the lanes that follow; a bare zone ends it
    section heading            a separate flow below, with its own lanes
    legend text @role          an entry in the key

- Nodes joined by an edge go in different lanes. An edge may skip lanes or point back.
- Nodes keep the order they are written in, so write neighbours next to each other.
- Edges into one node with the same role join into one line. A labelled edge stays apart.

```renmen
title 支払いが失敗しても、注文は消えない
lane 受付
  api 注文 API | `POST /orders`
lane 処理
  queue 支払いキュー | `order.created` @main
  retry 再試行キュー | 最大3回 @warn ~
lane 外部
  pay 決済サービス | カードの与信 @ext
edge api -> queue @main
edge queue retry -> pay
```

## Sequence: actors, messages

    actor id label | explanation   a participant, left to right
    msg a -> b : text              a message, top to bottom; a -> a is a step within one actor

```renmen
title The page updates before the server answers
actor ui Page | React
actor api API | Hono @ext
msg ui -> ui : update the list @main
msg ui -> api : `POST /todos`
msg api -> ui : `201 Created` @ok ~
```

## Marks

End a line with `~` for a dashed line, and with one role for its color. On an edge or a message they may also come before the `:`.

| Role | Use |
|---|---|
| `@base` | ordinary (default for nodes) |
| `@main` | the main flow |
| `@ok` | results, healthy states |
| `@warn` | decisions, things to watch |
| `@bad` | failures |
| `@ext` | outside systems |
| `@mute` | secondary (default for lines) |

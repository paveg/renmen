# renmen syntax

One statement per line. A line that starts with `#` is a comment. A file holds one kind of diagram.

## Any diagram

    title  the claim the diagram makes
    lead   one sentence under it

    set style rough            a looser hand, in lines and letters (default sketch)
    set legend below           auto (default) puts the key inside a loop that has room for it

- Backticks set an identifier in the code face: `POST /orders`.
- `\n` breaks a line at that point. Leave the rest to renmen, which breaks Japanese between phrases.
- The fonts have no emoji.

## Flow: lanes, nodes, edges

    lane heading | note        the next stage; end with ~ to shade it
      id label | explanation   a node in that lane (indented)
      id label || explanation  the same, set above or below the box when lanes run
                               across the page and that side is free
      group label              a boundary around the nodes that follow in that lane; a bare group ends it
    edge a b -> c d : label    a line from each on the left to each on the right;
                               without a label they chain: edge a -> b -> c
    zone label                 a boundary around the lanes that follow; a bare zone ends it
    section heading            a separate flow below, with its own lanes
    legend text @role          an entry in the key

- An edge may stay in its lane, skip lanes or point back. Nodes joined within a lane read best next to each other.
- End a node or an actor with a form: `[decision]` a diamond, `[store]` a cylinder, `[person]`, `[pill]` a start, an end or something outside.
- Nodes keep the order they are written in, so write neighbours next to each other.
- Edges from one node, or into one, with the same role share a point there. A labelled edge has its own arrowhead.
- An explanation of three lines or more is set from the left; use `\n` for a list.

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
    when condition                 a frame around the messages that follow, which happen only then;
                                   the next `when` is another case, and a bare one ends it

```renmen
title The page updates before the server answers
actor ui Page | React
actor api API | Hono @ext
msg ui -> ui : update the list @main
msg ui -> api : `POST /todos`
when saved
msg api -> ui : `201 Created` @ok ~
when the title is empty
msg api -> ui : `422`, undo the change @bad ~
```

## Marks

End a line with `~` for a dashed line, and with one role for its color. On an edge or a message they may also come before the `:`.

| Role | Use |
|---|---|
| `@base` | ordinary (default) |
| `@main` | the main flow |
| `@ok` | results, healthy states |
| `@warn` | decisions, things to watch |
| `@bad` | failures |
| `@ext` | outside systems |
| `@mute` | secondary |

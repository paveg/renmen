import type { LineKind } from "./ink.ts";
import type { Failure } from "./protocol.ts";

export type Lang = "en" | "ja";
export const EXAMPLES = ["upload", "signin", "cloud", "checkout", "offline"] as const;
export type Example = (typeof EXAMPLES)[number];

interface Copy {
  page: Record<
    | "title" | "description" | "headline" | "syntax" | "language" | "text" | "figure" | "hand" | "seen" | "light" | "dark" | "enlarge" | "share" | "download" | "color"
    | "examples" | "back" | "claude" | "claudeText" | "shell" | "shellText" | "file" | "fileText" | "copy" | "licenses" | "readme" | "script" | "figureTools",
    string
  >;
  examples: Record<Example, string>;
  roles: Record<string, string>;
  help: Record<LineKind, string>;
  say: {
    current: string;
    waiting: string;
    draft: string;
    old: string;
    broken: string;
    slow: string;
    blank: string;
    start: string;
    retry: string;
    copied: string;
    notCopied: string;
    notShared: string;
    badLink: string;
    untitled: string;
    fit: string;
    mistakes: (count: number) => string;
    failed: Record<Failure, string>;
  };
  starter: string;
  explain: (message: string, line?: number) => string | null;
}

const LIMIT = (20_000).toLocaleString("en-US");

const en: Copy = {
  page: {
    title: "renmen: hand-drawn diagrams from text",
    description: "Write what connects to what, and get a hand-drawn diagram as one SVG file. Runs in your browser; your text stays there.",
    headline: "Write what connects to what. renmen draws it.",
    syntax: "Syntax",
    language: "Language",
    text: "Text",
    figure: "Diagram",
    figureTools: "Diagram settings",
    hand: "Lines",
    seen: "Seen in",
    light: "Light",
    dark: "Dark",
    enlarge: "Full size",
    share: "Copy link",
    download: "Download SVG",
    color: "Color",
    examples: "Start from an example",
    back: "Back to my text",
    claude: "Let Claude Code write it",
    claudeText: "With the plugin, ask it to “draw how sign-in works”. It writes the text, draws it and looks at the result.",
    shell: "Draw from the command line",
    shellText: "`renmen upload.renmen` writes an SVG and a PNG next to the file.",
    file: "One file to publish",
    fileText: "The SVG carries its own letters and follows the reader’s light or dark setting, so an `<img>` is all it needs. Your text stays in this browser. A copied link holds it after the `#`, which browsers do not send to a server.",
    copy: "Copy",
    licenses: "Font and library licenses",
    readme: "https://github.com/paveg/renmen#readme",
    script: "Turn on JavaScript to draw your own text.",
  },
  examples: { upload: "Image upload", signin: "Sign-in sequence", cloud: "Cloud network", checkout: "Checkout", offline: "Offline sync" },
  roles: { base: "Ordinary", main: "Main flow", ok: "Results", warn: "Watch out", bad: "Failures", ext: "Outside systems", mute: "Secondary" },
  help: {
    title: "The claim your diagram makes, set in large letters on top.",
    lead: "One sentence under the title.",
    set: "A setting for the whole diagram: `set style rough`, or `set legend below`.",
    section: "Starts a separate flow below, with lanes of its own.",
    zone: "A frame around the lanes that follow. `zone` alone ends it.",
    lane: "The next stage. Boxes go under it, indented. It can have a heading: `lane Storage`.",
    legend: "An entry in the key: `legend retries @warn`.",
    edge: "An arrow between boxes, by id: `edge a -> b : label`. End with `~` to dash it.",
    actor: "Someone who takes part in a sequence: an id, then a name.",
    msg: "A message from one actor to another, in order: `msg a -> b : text`.",
    when: "A frame around the messages that follow, which happen only then.",
    node: "A box: an id, then its words, then small print after `|`. End with `[person]`, `[store]`, `[decision]` or `[pill]` to change its shape.",
    group: "A frame around the boxes that follow in this lane. `group` alone ends it.",
    comment: "A comment. It is not drawn.",
    empty: "Start a line with `lane`, `edge` or `title`. Indent it to make a box.",
  },
  say: {
    current: "The diagram matches the text.",
    waiting: "Getting ready to draw",
    draft: "In your device’s letters until the hand-drawn ones arrive",
    old: "Last version without mistakes",
    broken: "Fix the marked lines to see the diagram.",
    slow: "Still drawing. A long text takes a while.",
    blank: "A lane, two boxes and an arrow make a diagram.",
    start: "Write a small one",
    retry: "Try again",
    copied: "Copied",
    notCopied: "The browser did not allow copying. The link is in the address bar.",
    notShared: `A link holds up to ${LIMIT} characters. Shorten the text to share it.`,
    badLink: "The text in this link could not be read. The link may be cut off, or its text too long. Here is an example instead.",
    untitled: "Diagram of the text",
    fit: "Fit",
    mistakes: (count) => (count === 1 ? "1 line to fix" : `${count} lines to fix`),
    failed: {
      long: `Texts of up to ${LIMIT} characters can be drawn. Shorten this one.`,
      slow: "Drawing took too long and was stopped. Shorten the text, or split it into two diagrams.",
      program: "The drawing program did not load. Check your connection.",
      letters: "The hand-drawn letters did not load. Check your connection.",
      unknown: "This text could not be drawn. Undo your last change, or try again.",
    },
  },
  starter: "title My first diagram\nlane\n  a Browser [person]\nlane\n  b Server | answers @main\nedge a -> b : asks\n",
  explain: () => null,
};

const JAPANESE: [RegExp, string][] = [
  [/^unknown role @(.+?); use (.+)$/, "@$1 という役割はありません。$2 のどれかを使います。"],
  [/^unknown form \[(.+?)\]; use (.+)$/, "[$1] という形はありません。$2 のどれかを使います。"],
  [/^\[(.+)\] is the form of a node or an actor$/, "[$1] は形の指定です。箱か actor の行でだけ使えます。"],
  [/^"(.+)" belongs to a flow diagram, not a sequence one$/, "$1 はフロー図の書き方です。シーケンス図とは混ぜられません。"],
  [/^"(.+)" belongs to a sequence diagram, not a flow one$/, "$1 はシーケンス図の書き方です。フロー図とは混ぜられません。"],
  [/^this line needs a label$/, "ID と名前を書きます。"],
  [/^(.+) needs a label$/, "ID の $1 に続けて、名前を書きます。"],
  [/^"(.*)" is not an id; .+$/, "「$1」は ID に使えません。英数字と _ と - だけで書きます。"],
  [/^an indented line is a node, and needs a lane above it$/, "字下げした行は箱になります。その前に lane の行が必要です。"],
  [/^id (.+) is already used$/, "ID の $1 は、ほかの行で使っています。"],
  [/^no setting "(.+)"; use (.+)$/, "$1 という設定はありません。使えるのは $2 です。"],
  [/^set (.+) to (.+)$/, "$1 に指定できるのは $2 です。"],
  [/^an edge is "(.+)"$/, "矢印は $1 の形で書きます。"],
  [/^a message is "(.+)"$/, "メッセージは $1 の形で書きます。"],
  [/^no node (.+); define it in a lane above$/, "ID が $1 の箱はありません。これより上の lane に書きます。"],
  [/^no actor (.+); define it above$/, "ID が $1 の actor はありません。これより上に書きます。"],
  [/^a label needs an edge of its own; .+$/, "ラベルを付ける矢印は、1本ずつ別の行に書きます。"],
  [/^(.+) and (.+) are in different sections$/, "$1 と $2 は別の section にあるので、つなげません。"],
  [/^(.+) points at itself$/, "$1 から $1 自身への矢印は引けません。"],
  [/^(.+) -> (.+) is already drawn$/, "$1 から $2 への矢印は、もう書いてあります。"],
  [/^unknown keyword "(.*)"; indent it if it is a node$/, "$1 という書き出しはありません。箱にするなら、行の頭に空白を入れます。"],
  [/^nothing to draw: .+$/, "描くものがありません。lane と箱か、actor と msg を書きます。"],
  [/^this case has no messages$/, "この when のあとに msg がありません。"],
  [/^this section has no lanes$/, "この section に lane がありません。"],
  [/^(?:this zone|the zone above) has no lanes$/, "zone の中に lane がありません。"],
  [/^this lane has no nodes$/, "この lane に箱がありません。下の行に、字下げして書きます。"],
  [/^(?:this group|the group above) has no nodes$/, "group の中に箱がありません。"],
  [/^the font has no glyph for "(.+)" \((.+)\)$/, "「$1」（$2）の字形がフォントにありません。ほかの文字に替えます。"],
  [/^the smallest text is (.+?)px when shown (.+?)px wide \(the diagram is (.+?)px\); .+$/, "幅$2pxで表示すると、いちばん小さい文字が$1pxになります（図の幅は$3px）。図を分けるか、文を短くします。"],
];

const ja: Copy = {
  page: {
    title: "renmen：テキストから手書き風の図を描く",
    description: "テキストでつながりを書くと、手書き風の図になります。図は1つのSVGファイルとして保存できます。ブラウザの中だけで動き、テキストは外に送りません。",
    headline: "テキストでつながりを書くと、手書き風の図になります。",
    syntax: "構文（英語）",
    language: "言語",
    text: "テキスト",
    figure: "図",
    figureTools: "図の設定",
    hand: "線",
    seen: "配色",
    light: "ライト",
    dark: "ダーク",
    enlarge: "実際のサイズ",
    share: "リンクをコピー",
    download: "SVG をダウンロード",
    color: "色",
    examples: "サンプルから作る",
    back: "書いていたテキストに戻る",
    claude: "Claude Code に描いてもらう",
    claudeText: "プラグインを入れて「サインインの流れを図にして」と頼むと、Claude Codeがテキストを書いて図を作り、仕上がりも確認します。",
    shell: "コマンドで描く",
    shellText: "`renmen upload.renmen` で、同じフォルダーにSVGとPNGが保存されます。",
    file: "SVGファイル1つで公開できます",
    fileText: "文字の形もSVGに含まれているので、`<img>`で貼るだけで表示できます。配色は、見る人のライト／ダーク設定に合わせて変わります。書いたテキストがサーバーに送られることはありません。コピーしたリンクでは`#`の後ろに入りますが、この部分もブラウザからは送信されません。",
    copy: "コピー",
    licenses: "フォントとライブラリのライセンス",
    readme: "https://github.com/paveg/renmen/blob/main/README.ja.md",
    script: "自分のテキストを図にするには、JavaScript を有効にしてください。",
  },
  examples: { upload: "画像のアップロード", signin: "サインインの流れ", cloud: "クラウドの構成", checkout: "注文と在庫", offline: "オフラインの同期" },
  roles: { base: "ふつう", main: "主な流れ", ok: "結果", warn: "注意", bad: "失敗", ext: "外部のシステム", mute: "補足" },
  help: {
    title: "図でいちばん言いたいこと。上に大きく入ります。",
    lead: "題の下に入る一文。",
    set: "図全体の設定。`set style rough` か `set legend below` のように書きます。",
    section: "ここから下に、別の流れを描きます。lane も新しく書きます。",
    zone: "続く lane を囲む枠。`zone` だけの行で終わります。",
    lane: "次の段階。箱は、この下に字下げして書きます。`lane 保存先` のように見出しも付けられます。",
    legend: "凡例の項目。`legend 再試行 @warn` のように書きます。",
    edge: "箱と箱を ID でつなぐ矢印。`edge a -> b : ラベル` と書きます。最後に `~` を付けると破線になります。",
    actor: "シーケンス図の登場者。ID、名前の順に書きます。",
    msg: "登場者から登場者へのメッセージ。上から順に並びます。`msg a -> b : 内容` と書きます。",
    when: "続く msg を囲む枠。この条件のときだけ起きることを入れます。",
    node: "箱。ID、名前の順に書き、`|` のあとに説明を足せます。最後に `[person]` `[store]` `[decision]` `[pill]` を付けると形が変わります。",
    group: "この lane で続く箱を囲む枠。`group` だけの行で終わります。",
    comment: "コメント。図には出ません。",
    empty: "`lane` `edge` `title` のどれかで書き始めます。字下げした行は箱になります。",
  },
  say: {
    current: "テキストの内容が図に反映されています。",
    waiting: "描く準備をしています",
    draft: "手書き風の文字を読み込むまで、端末のフォントで表示しています",
    old: "誤りが入る前の図です",
    broken: "印の付いた行を直すと、図になります。",
    slow: "描いています。テキストが長いと時間がかかります。",
    blank: "lane と箱を2つ、矢印を1本書けば、図になります。",
    start: "小さな図から始める",
    retry: "もう一度試す",
    copied: "コピーしました",
    notCopied: "ブラウザでコピーが許可されませんでした。リンクはアドレス欄にあります。",
    notShared: `リンクに入るのは${LIMIT}文字までです。共有するには、テキストを短くしてください。`,
    badLink: "このリンクのテキストは読めませんでした。リンクが途中で切れているか、テキストが長すぎます。代わりにサンプルを表示しています。",
    untitled: "テキストから描いた図",
    fit: "全体",
    mistakes: (count) => `直す行が${count}つあります`,
    failed: {
      long: `描けるのは${LIMIT}文字までです。テキストを短くしてください。`,
      slow: "時間がかかりすぎたので、描くのをやめました。テキストを短くするか、2つの図に分けてください。",
      program: "図を描くプログラムを読み込めませんでした。接続を確かめてください。",
      letters: "手書き風の文字を読み込めませんでした。接続を確かめてください。",
      unknown: "このテキストは図にできませんでした。直前の変更を取り消すか、もう一度試してください。",
    },
  },
  starter: "title はじめての図\nlane\n  a ブラウザ [person]\nlane\n  b サーバー | 答えを返す @main\nedge a -> b : 尋ねる\n",
  explain: (message, line) => {
    const found = JAPANESE.find(([pattern]) => pattern.test(message));
    return found ? `${line ? `${line}行目：` : ""}${message.replace(...found)}` : null;
  },
};

export const COPY: Record<Lang, Copy> = { en, ja };

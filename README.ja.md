<div align="center">

# renmen

**[Claude Code](https://code.claude.com) で書いて、そのままブログに貼れる図。**<br>
テキストから、1ファイル完結の手書き風 SVG を生成します。日本語と英語に対応しています。

[![npm](https://img.shields.io/npm/v/renmen)](https://www.npmjs.com/package/renmen)
[![CI](https://github.com/paveg/renmen/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/renmen/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) · 日本語

[インストール](#インストール) · [使い方](#使い方) · [描ける図](#描ける図) ·
[オプション](#オプション) · [コードから使う](#コードから使う) · [制限事項](#制限事項) · [構文](docs/syntax.md)

![アプリが画像を API に送信し、API がキューに投入。ワーカーが変換処理を行い、3回失敗したものは退避する流れ](docs/images/upload.ja.svg)

</div>

## なぜ renmen か

AI エージェントは要素同士のつながりを書くのは得意ですが、座標を計算して図形を並べるのは苦手です。そのため renmen では、関係性だけをテキストで記述します。箱のサイズ、改行位置、矢印のルートはすべて renmen が自動で決めます。Claude Code などのコーディングエージェントから使う前提で設計しましたが、人間が直接書くこともできます。

|  |  |
| --- | --- |
| 🤖 **エージェント向け** | 1つの図は十数行で書けます。構文エラーは行番号つきでまとめて返し、目視確認用の PNG も毎回同時に書き出します。 |
| 🇯🇵 **読みやすい日本語** | 文節の切れ目で自然に改行し、和文と欧文でテイストの合う書体を組み合わせています。 |
| 🖋️ **手書き風でも読みやすい** | `sketch` と `rough` の2つのスタイルを用意しています。表示幅に対して文字が小さくなりすぎる場合は警告を出します。 |
| 📦 **1ファイルで完結** | 使用する文字の字形と、ライト／ダーク両対応の配色を SVG 内に埋め込みます。Web フォントもスクリプトも不要です。 |
| 🔒 **外部通信なし** | 描画時にネットワーク通信を行わず、生成された SVG も外部リソースを一切読み込みません。 |
| ⚡ **ブラウザ不要** | [クラウド構成図](examples/cloud.ja.renmen)なら、プロセス起動込みで SVG 出力まで約60ms、PNG 出力まで約240msです（Apple M3 / Node 26）。 |
| 🔁 **毎回同じ出力** | 同じ入力からは常に同一のバイト列を生成するため、SVG の差分を見るだけで図の変更に気づけます。 |

名前は、筆を紙から離さずに文字を続けて書く書道の「連綿（れんめん）」に由来します。

## インストール

[プレイグラウンド](https://paveg.github.io/renmen/ja/)では、インストールせずに試せます。テキストを書き換えると、その場で図になります。

Claude Code では、プラグインを導入するとコマンドとスキルの両方が使えるようになります。スキルは図の記述から描画、結果の確認までを一貫して行います。

```
/plugin marketplace add paveg/renmen
/plugin install renmen@renmen
```

CLI や他のエージェントから使う場合は、npm でインストールします。エージェントには [`skills/renmen/SKILL.md`](skills/renmen/SKILL.md) を読み込ませてください。

```sh
npm install -g renmen
```

Nix では、インストールせずに実行することも、プロファイルに追加することもできます。flake には overlay（`overlays.default`）も用意しています。

```sh
nix run github:paveg/renmen -- upload.renmen
nix profile add github:paveg/renmen
```

| 動作環境 | 要件 |
| --- | --- |
| Node.js | `>=22.18`（CI では 24 を使用） |
| npm | プラグインの依存パッケージ導入に必要 |

## 使い方

Claude Code では「この構成を図にして」「サインインの流れを描いて」のように指示します。

直接書く場合の例です。冒頭の図は、以下の記述だけで生成できます。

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

```sh
renmen upload.renmen   # 同じディレクトリに upload.svg と upload.png を書き出す
renmen syntax          # 構文リファレンスをすべて表示する
```

## 描ける図

| | |
|---|---|
| **構成図**：層やサービスを枠でグループ化できる | **シーケンス図**：処理結果ごとに枠で区切れる |
| ![クラウドの構成図](docs/images/cloud.ja.svg) | ![メールで届くリンクからサインインする流れ](docs/images/signin.ja.svg) |
| **フロー図**：矢印のラベルや、複数の起点・終点を描ける | **`rough` スタイル**：冒頭の図をラフな線で描いた例 |
| ![支払いが確定してから在庫を引く注文の流れ](docs/images/checkout.ja.svg) | ![冒頭の図を、よりゆるい線で描いたもの](docs/images/upload-rough.ja.svg) |

各図のソースは [`examples/`](examples/) に、構文の詳細は [`docs/syntax.md`](docs/syntax.md)（英語）にあります。

## オプション

| オプション | 説明 |
| --- | --- |
| `--fit <px>` | 図を配置するコンテンツ幅（デフォルト: 768）。仕上がりに最も大きく影響します。横向き（右方向）と縦向き（下方向）の両方でレイアウトを試し、この幅に収めたときに文字がほぼ原寸で読める案のうち、高さが最も抑えられる配置を選びます。 |
| `--style <name>` | 描画スタイルを `sketch`（デフォルト）または `rough` から選びます。ファイル内に `set style rough` と書いて指定することもできます。 |
| `--background` | SVG に背景色を付けます（未指定時は透過）。 |
| `--mode <name>` | PNG 出力時の配色を `light` または `dark` で指定します（SVG は閲覧側の設定に自動追従します）。 |
| `--check` | ファイルを書き出さず、描画サイズのみを出力します。 |

その他のオプションは `renmen --help` で確認できます。

## コードから使う

```ts
import { renderPng, renderSvg } from "renmen";

const { svg, warnings } = await renderSvg(source, { fit: 720 });
const { png } = await renderPng(source, { mode: "dark", scale: 2 });
```

入力に誤りがあると `ParseError` がスローされます。`problems` 配列の各要素に `line`（行番号）と `message`（エラー内容）が入っています。

## Web ページに載せる

通常の `<img>` タグで埋め込めます。使用する文字の字形とライト／ダーク両対応の配色が SVG に埋め込まれているため、Web フォントは不要で、配色は `prefers-color-scheme` に自動追従します。Chrome では親ページ側の `color-scheme` にも対応しているため、独自のダークモード切り替えがあるサイトでは、ダークテーマ側に `color-scheme: dark` を指定するだけで切り替わります（Safari・Firefox での挙動は未確認です）。

npm の README のように、ダークモード環境でも背景が白いままのページに載せる場合は `--background` を指定してください。デフォルトでは透過している背景が塗りつぶされます。この README 内の図でも使用しています。

## 制限事項

- 文字幅の計算時にカーニングは考慮されません。
- 内蔵フォントに絵文字は含まれていません。絵文字を使うと、該当する行番号と文字を表示して停止します。
- `group` は単一レーン内のノードを、`zone` はレーン全体を囲むための枠です。同じ種類の枠同士は入れ子にできません。
- レーン数と1レーンあたりのノード数がどちらも多い図は、狭い表示幅には収まりきりません。警告が出た場合は図を分割してください。

## 仕組み

![書き手が関係性を記述し、renmen が解析・配置・描画を実行。Claude が PNG を確認してテキストを修正する流れ](docs/images/architecture.ja.svg)

`parse` がテキストを読み込み、`src/layout/` の配置処理が座標の決まった図形群（`Scene`）へと変換します。`svg` は、あらゆる `Scene` をどちらのスタイルでも描画できます。新しい種類の図を追加したい場合は、レイアウト処理を足すだけで対応できます。

## ドキュメント

- [構文](docs/syntax.md)（英語）：記述できる記法の全リファレンス（`renmen syntax` でも表示可能）
- [スキル](skills/renmen/SKILL.md)（英語）：エージェントが図を設計・描画・確認するための手順
- [サンプル](examples/)：この README で使われている図などのソース

## 謝辞

手書き風の見た目は [Excalidraw](https://excalidraw.com) から着想を得ています（コードやフォントは流用していません）。日本語の改行処理には [BudouX](https://github.com/google/budoux) を、PNG 出力には [resvg](https://github.com/linebender/resvg) を使用しています。

## ライセンス

[MIT](LICENSE) です。`fonts/` に同梱しているフォントは SIL Open Font License で配布されており、それぞれ以下の調整を行っています。

- [Kiwi Maru](fonts/OFL-KiwiMaru.txt)：収録文字を Windows-31J と一般的な記号に絞り込み、約物の幅を詰めたうえで、一部の記号を [Klee One](fonts/OFL-KleeOne.txt) から補完しています。
- [Yomogi](fonts/OFL-Yomogi.txt)：収録文字を JIS 第1水準と一般的な記号に絞り込んでいます。
- [Shantell Sans](fonts/OFL-ShantellSans.txt)：2ウェイトの欧文のみに絞り込み、数字の「2」と混同しないよう「Z」の字形を描き直しています。
- [M PLUS 1 Code](fonts/OFL-MPLUS1Code.txt)：ウェイト500の欧文のみに絞り込んでいます。

生成される各 SVG には、その図の中で実際に使う文字の分だけが埋め込まれます。

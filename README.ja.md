<div align="center">

# renmen

**[Claude Code](https://code.claude.com) が書けて、そのままブログに載せられる図。**<br>
テキストから、手書き風の SVG を1ファイルで作ります。日本語と英語に対応しています。

[![npm](https://img.shields.io/npm/v/renmen)](https://www.npmjs.com/package/renmen)
[![CI](https://github.com/paveg/renmen/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/renmen/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) · 日本語

[インストール](#インストール) · [使い方](#使い方) · [描ける図](#描ける図) ·
[オプション](#オプション) · [ライブラリ](#コードから使う) · [制限](#制限) · [構文](docs/syntax.md)

![アプリが画像を API に送り、API がキューに入れる。ワーカーが変換し、3回失敗したものは退避する](docs/images/upload.ja.svg)

</div>

## なぜ renmen か

エージェントは、何と何がつながるかを書くのは得意ですが、座標で箱を並べるのは苦手です。そこで renmen のファイルには関係だけを書きます。箱の大きさ、改行、矢印の経路は renmen が決めます。Claude Code などのコーディングエージェントから使うために作りましたが、手でも書けます。

|  |  |
| --- | --- |
| 🤖 **エージェント向け** | 1つの図は十数行で書けます。誤りは行番号を付けてまとめて返し、目で確かめるための PNG も毎回書き出します。 |
| 🇯🇵 **読みやすい日本語** | 文節の切れ目で改行し、日本語と英字には雰囲気の合う書体を使います。 |
| 🖋️ **手書き風でも読める** | `sketch` と `rough` の2つのスタイルがあります。載せる幅に対して文字が小さすぎるときは警告します。 |
| 📦 **載せるのは1ファイル** | 使う文字の字形と、明暗2つの配色を SVG に収めます。Web フォントもスクリプトも要りません。 |
| 🔒 **外に何も送らない** | 描画では通信せず、できた SVG も外部から何も読み込みません。 |
| ⚡ **ブラウザ不要** | [クラウド構成図](examples/cloud.ja.renmen)なら、起動も含めて SVG まで約60ms、PNG まで約240msです（Apple M3、Node 26）。 |
| 🔁 **毎回同じ結果** | 同じテキストからは同じバイト列ができるので、SVG に差分が出たら図が変わったと分かります。 |

名前は、筆を紙から離さずに文字を続けて書く、書道の「連綿」から取りました。

## インストール

Claude Code では、プラグインを入れるとコマンドとスキルの両方が使えます。スキルは、図を書いて描画し、結果を確かめるところまで行います。

```
/plugin marketplace add paveg/renmen
/plugin install renmen@renmen
```

シェルやほかのエージェントから使う場合は、npm で入れます。エージェントには [`skills/renmen/SKILL.md`](skills/renmen/SKILL.md) を渡してください。

```sh
npm install -g renmen
```

| 必要なもの | バージョン |
| --- | --- |
| Node.js | `>=22.18`（CI では24を使用） |
| npm | プラグインが依存パッケージを入れるときに使います |

## 使い方

Claude Code では「この構成を図にして」「サインインの流れを描いて」のように頼みます。

手で書く場合、冒頭の図のソースはこれで全部です。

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
renmen upload.renmen   # 同じ場所に upload.svg と upload.png を書き出す
renmen syntax          # 書き方をすべて表示する
```

## 描ける図

| | |
|---|---|
| **構成図**：層やサービスを枠で囲める | **シーケンス図**：結果ごとに枠で分けられる |
| ![クラウドの構成図](docs/images/cloud.ja.svg) | ![メールで届くリンクからサインインする流れ](docs/images/signin.ja.svg) |
| **フロー図**：矢印のラベルや、複数の入口と出口を描ける | **`rough` スタイル**：冒頭の図を描いたもの |
| ![支払いが確定してから在庫を引く注文の流れ](docs/images/checkout.ja.svg) | ![冒頭の図を、よりゆるい線で描いたもの](docs/images/upload-rough.ja.svg) |

ソースは [`examples/`](examples/) に、構文は [`docs/syntax.md`](docs/syntax.md)（英語）にあります。

## オプション

| オプション | 働き |
| --- | --- |
| `--fit <px>` | 図を載せる段の幅です（既定は768）。仕上がりに最も影響します。右向きと下向きの両方で配置を試し、この幅で文字がほぼ原寸に保たれるもののうち、最も低い図を選びます。 |
| `--style <name>` | `sketch`（既定）か `rough` です。ファイルに `set style rough` と書いても指定できます。 |
| `--background` | SVG の背景を塗ります。指定しなければ透明です。 |
| `--mode <name>` | PNG の配色を `light` か `dark` で選びます。SVG の配色は見る人の設定に従います。 |
| `--check` | ファイルを書き出さず、表示されるサイズだけを出力します。 |

残りは `renmen --help` で確認できます。

## コードから使う

```ts
import { renderPng, renderSvg } from "renmen";

const { svg, warnings } = await renderSvg(source, { fit: 720 });
const { png } = await renderPng(source, { mode: "dark", scale: 2 });
```

ソースに誤りがあると `ParseError` を投げます。`problems` の各要素に `line` と `message` が入っています。

## ページに載せる

`<img>` で貼ります。使う文字の字形と明暗両方の配色が SVG に入っているので、Web フォントは要らず、配色は `prefers-color-scheme` に従います。Chrome では、周りのページの `color-scheme` にも従います。独自のダークモード切り替えがあるサイトでは、暗い側に `color-scheme: dark` を指定するだけで済みます。Safari と Firefox では確かめていません。

npm の README のように、ダークモードで見ても白いままのページでは `--background` を付けてください。図の背景は通常は透明ですが、これで塗られます。このページの図にも付けています。

## 制限

- 文字幅の計算では、カーニングを考慮しません。
- フォントに絵文字がありません。使うと、行番号と文字を示して止まります。
- `group` は1つのレーンの中のノードを、`zone` はレーン全体を囲みます。同じ種類の枠は入れ子にできません。
- レーンが多く、1レーンのノードも多い図は、狭い段には収まりません。警告が出たら図を分けてください。

## 仕組み

![書き手は関係を書く。renmen が解析、配置、描画をする。Claude が PNG を見てテキストを書き直す](docs/images/architecture.ja.svg)

`parse` がテキストを読み、`src/layout/` の配置処理が、位置の決まった図形の集まり（`Scene`）に変えます。`svg` は、どの `Scene` もどちらのスタイルでも描けます。新しい種類の図を増やすには、配置処理を足します。

## ドキュメント

- [構文](docs/syntax.md)（英語）：ファイルに書けることのすべて。`renmen syntax` でも表示できます
- [スキル](skills/renmen/SKILL.md)（英語）：エージェントが図を考え、描き、確かめる手順
- [サンプル](examples/)：このページの図などのソース

## 謝辞

手書き風の見た目は [Excalidraw](https://excalidraw.com) から着想を得ました。コードとフォントは共有していません。日本語の改行には [BudouX](https://github.com/google/budoux) を、PNG の出力には [resvg](https://github.com/linebender/resvg) を使っています。

## ライセンス

[MIT](LICENSE) です。`fonts/` のフォントは SIL Open Font License で配布されており、次のように手を加えています。

- [Kiwi Maru](fonts/OFL-KiwiMaru.txt)：Windows-31J の文字と一般的な記号に絞り、約物の幅を詰め、一部の記号を [Klee One](fonts/OFL-KleeOne.txt) から補いました。
- [Yomogi](fonts/OFL-Yomogi.txt)：JIS 第1水準の文字と一般的な記号に絞りました。
- [Shantell Sans](fonts/OFL-ShantellSans.txt)：2つの太さと欧文に絞り、2に見えないように Z を描き直しました。
- [M PLUS 1 Code](fonts/OFL-MPLUS1Code.txt)：太さ500の欧文に絞りました。

各 SVG に埋め込むのは、その図で使う文字だけです。

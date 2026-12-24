import cloud from "../examples/cloud.renmen";
import signin from "../examples/signin.ja.renmen";
import upload from "../examples/upload.ja.renmen";
import { STYLES, type Mode, type Style } from "../src/theme.ts";
import { MAX_CHARACTERS, type Answer, type Reply, type Request } from "./protocol.ts";

const EXAMPLES: Record<string, string> = { upload, signin, cloud };
const SLOW_MS = 1_000;
const GIVE_UP_MS = 9_000;

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const editor = find<HTMLTextAreaElement>("source");
const examples = find<HTMLSelectElement>("examples");
const own = find<HTMLOptionElement>("own");
const link = find("link");
const mistakes = find("mistakes");
const share = find("share");
const shared = find("shared");
const state = find("state");
const progress = find<HTMLProgressElement>("progress");
const figure = find("figure");
const image = find<HTMLImageElement>("image");
const warnings = find("warnings");
const download = find<HTMLAnchorElement>("download");
const radio = (name: string, value: string) => document.querySelector<HTMLInputElement>(`input[name=${name}][value=${value}]`)!;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, properties: Partial<HTMLElementTagNameMap[K]>, ...children: Node[]): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

let style: Style | undefined;
let mode: Mode = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
let wanted: Request;
let inFlight: Request | null = null;
let worker: Worker | null = null;
let patience = 0;

function draw(): void {
  clearTimeout(typing);
  shared.textContent = "";
  wanted = { text: editor.value, style, mode };
  if (!inFlight) send();
}

function send(): void {
  if (!worker) {
    worker = new Worker("worker.js", { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => receive(data);
    worker.onerror = () => giveUp("図を描くプログラムを読み込めませんでした。接続を確かめてからテキストを編集すると、もう一度読み込みます。");
  }
  inFlight = wanted;
  worker.postMessage(wanted);
}

function receive(reply: Reply): void {
  clearTimeout(patience);
  if (reply.kind === "busy") {
    patience = window.setTimeout(() => {
      state.textContent = "描いています。テキストが長いと時間がかかります。";
      patience = window.setTimeout(() => giveUp("描くのに時間がかかりすぎるため、中止しました。テキストを短くしてください。"), GIVE_UP_MS);
    }, SLOW_MS);
  } else if (reply.kind === "loading") {
    progress.hidden = false;
    if (image.src.startsWith("blob:")) state.textContent = "文字の形を読み込んでいます。";
    if (reply.total > 0) progress.value = reply.received / reply.total;
  } else {
    finish(reply);
  }
}

function giveUp(message: string): void {
  clearTimeout(patience);
  worker?.terminate();
  worker = null;
  finish({ kind: "failed", message });
}

function finish(answer: Answer): void {
  progress.hidden = true;
  show(answer);
  const changed = inFlight !== wanted;
  inFlight = null;
  if (changed) send();
}

const urlOf = (svg: string) => URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));

function show(answer: Answer): void {
  const problems = answer.kind === "mistakes" ? answer.problems : [];
  editor.setAttribute("aria-invalid", String(problems.length > 0));
  mistakes.replaceChildren(
    ...(problems.length > 0
      ? [
          make("p", { textContent: `${problems.length}か所を直してください。選ぶと、その行へ移動します。` }),
          make("ul", { lang: "en" }, ...problems.map(({ line, message }) => make("li", {}, make("button", { type: "button", textContent: `line ${line}: ${message}`, onclick: () => goTo(line) })))),
        ]
      : []),
  );

  figure.classList.toggle("old", answer.kind !== "drawn" && !image.hidden);
  if (answer.kind !== "drawn") {
    const reason = answer.kind === "failed" ? answer.message : "テキストに誤りがあります。";
    state.textContent = image.hidden ? reason : `${reason}図は、いまのテキストのものではありません。`;
    return;
  }
  state.textContent = "テキストのとおりの図です。";
  warnings.replaceChildren(...answer.warnings.map((warning) => make("li", { textContent: `warning: ${warning}` })));
  radio("style", style ?? answer.style).checked = true;
  URL.revokeObjectURL(image.src);
  URL.revokeObjectURL(download.href);
  image.src = urlOf(answer.preview);
  image.alt = answer.title || "テキストから描いた図";
  image.removeAttribute("width");
  image.removeAttribute("height");
  image.hidden = false;
  download.href = urlOf(answer.file);
}

function goTo(line: number): void {
  const end = editor.value.split("\n").slice(0, line).join("\n").length;
  editor.focus();
  editor.setSelectionRange(end, end);
  editor.scrollTop = (line - 3) * parseFloat(getComputedStyle(editor).lineHeight);
}

let typing = 0;
let lastOwnText = "";
function changed(): void {
  const name = Object.keys(EXAMPLES).find((name) => EXAMPLES[name] === editor.value);
  if (!name) {
    lastOwnText = editor.value;
    own.disabled = own.hidden = false;
  }
  examples.value = name ?? "";
  link.textContent = "";
  clearTimeout(typing);
  typing = window.setTimeout(draw, 150);
}

function replace(text: string): void {
  const focused = document.activeElement;
  editor.focus();
  editor.select();
  // Deprecated, but the only way to set text that the browser's undo takes back.
  document.execCommand("insertText", false, text);
  if (focused instanceof HTMLElement) focused.focus();
}

const encoded = (text: string) => btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

function readLink(): { text: string; style: Style | undefined } | null {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const data = parameters.get("text");
  if (!data) return null;
  // A character takes at most three bytes, and those take four letters.
  if (data.length > MAX_CHARACTERS * 4) throw new Error("too long");
  const bytes = Uint8Array.from(atob(data.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.length > MAX_CHARACTERS) throw new Error("too long");
  const name = parameters.get("style");
  const picked = STYLES.find((option) => option === name);
  if (name !== null && !picked) throw new Error("unknown style");
  return { text, style: picked };
}

function openLink(put: (text: string) => void): void {
  try {
    const found = readLink();
    if (!found) return;
    ({ style } = found);
    image.hidden = true;
    download.removeAttribute("href");
    state.textContent = "リンクのテキストを描いています。";
    put(found.text);
  } catch {
    link.textContent = "このリンクのテキストは読めませんでした。リンクが途中で切れているか、長すぎます。";
  }
}

editor.addEventListener("input", changed);
examples.addEventListener("change", () => replace(EXAMPLES[examples.value] ?? lastOwnText));
for (const option of document.querySelectorAll<HTMLInputElement>("input[name=style]")) {
  option.addEventListener("change", () => {
    style = option.value as Style;
    draw();
  });
}
function light(): void {
  document.documentElement.style.colorScheme = mode;
  draw();
}
for (const option of document.querySelectorAll<HTMLInputElement>("input[name=mode]")) {
  option.addEventListener("change", () => {
    mode = option.value as Mode;
    light();
  });
}
share.addEventListener("click", async () => {
  if (editor.value.length > MAX_CHARACTERS) {
    shared.textContent = `リンクにできるのは${MAX_CHARACTERS.toLocaleString()}文字までです。`;
    return;
  }
  history.replaceState(null, "", `#${style ? `style=${style}&` : ""}text=${encoded(editor.value)}`);
  try {
    await navigator.clipboard.writeText(location.href);
    shared.textContent = "コピーしました。";
  } catch {
    shared.textContent = "コピーできませんでした。アドレス欄のリンクを使ってください。";
  }
});
addEventListener("hashchange", () => openLink(replace));

radio("mode", mode).checked = true;
openLink((text) => {
  editor.value = text;
  changed();
});
light();

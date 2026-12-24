import { STYLES, type Mode, type Style } from "../src/theme.ts";
import { COPY, EXAMPLES, type Example, type Lang } from "./copy.ts";
import { ink, kindOf, recolored, roleOf, wordsOf } from "./ink.ts";
import { TEXTS } from "./texts.ts";
import { MAX_CHARACTERS, type Answer, type Failure, type Figure, type Mark, type Reply, type Request } from "./protocol.ts";

const SLOW_MS = 1_000;
const GIVE_UP_MS = 9_000;
const MISTAKE_DELAY_MS = 600;

const lang = document.documentElement.lang as Lang;
const { page: words, say, help: helpFor, explain, starter } = COPY[lang];

const find = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const desk = find<HTMLElement>("desk");
const editor = find<HTMLTextAreaElement>("source");
const inkLayer = find<HTMLElement>("ink");
const link = find<HTMLElement>("link");
const help = find<HTMLElement>("help");
const roles = find<HTMLFieldSetElement>("roles");
const mistakes = find<HTMLElement>("mistakes");
const figure = find<HTMLElement>("figure");
const image = find<HTMLImageElement>("image");
const overlay = find<SVGSVGElement>("marks");
const state = find<HTMLElement>("state");
const progress = find<HTMLProgressElement>("progress");
const act = find<HTMLButtonElement>("act");
const warnings = find<HTMLElement>("warnings");
const zoom = find<HTMLButtonElement>("zoom");
const share = find<HTMLButtonElement>("share");
const shared = find<HTMLElement>("shared");
const download = find<HTMLAnchorElement>("download");
const back = find<HTMLButtonElement>("back");
const language = find<HTMLAnchorElement>("language");
const gallery = [...document.querySelectorAll<HTMLButtonElement>("#examples button")];
const radio = (name: string, value: string) => document.querySelector<HTMLInputElement>(`input[name=${name}][value="${value}"]`);

function make<K extends keyof HTMLElementTagNameMap>(tag: K, properties: Partial<HTMLElementTagNameMap[K]>, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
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

type Stage =
  | { name: "current" | "waiting" | "draft" | "old" | "broken" | "slow" | "blank" }
  | { name: "failed"; why: Failure };
let givenText: string | null = editor.defaultValue;
let shownFor: string | null = null;

function stage(next: Stage): void {
  desk.dataset.state = next.name;
  const fileIsOfAnotherText = (next.name === "waiting" || next.name === "slow") && editor.value !== givenText;
  if (fileIsOfAnotherText) keepFile(null);
  const blank = next.name === "blank";
  state.textContent = next.name === "failed" ? say.failed[next.why] : say[next.name];
  act.hidden = !blank && next.name !== "failed";
  act.textContent = blank ? say.start : say.retry;
  if (next.name !== "waiting" && next.name !== "draft") progress.hidden = true;
}

function draw(): void {
  clearTimeout(typing);
  wanted = { text: editor.value, style, mode };
  const parameters = [style && `style=${style}`, `mode=${mode}`, exampleIn() ? `example=${exampleIn()}` : `text=${encoded(editor.value)}`];
  language.hash = parameters.filter(Boolean).join("&");
  if (!inFlight) send();
}

function send(): void {
  if (!worker) {
    worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => receive(data);
    worker.onerror = () => giveUp("program");
  }
  inFlight = wanted;
  worker.postMessage(wanted);
}

function receive(reply: Reply): void {
  if (reply.kind === "letters") {
    if (reply.loaded) draw();
    else stage({ name: "failed", why: "letters" });
    return;
  }
  if (reply.kind === "loading") {
    clearTimeout(patience);
    progress.hidden = false;
    if (reply.total > 0) progress.value = reply.received / reply.total;
    else progress.removeAttribute("value");
    if (desk.dataset.state !== "draft") stage({ name: "waiting" });
    return;
  }
  clearTimeout(patience);
  if (reply.kind === "busy") {
    patience = window.setTimeout(() => {
      stage({ name: "slow" });
      patience = window.setTimeout(() => giveUp("slow"), GIVE_UP_MS);
    }, SLOW_MS);
    return;
  }
  finish(reply);
}

function giveUp(why: Failure): void {
  clearTimeout(patience);
  worker?.terminate();
  worker = null;
  finish({ kind: "failed", why });
}

function finish(answer: Answer): void {
  const changed = inFlight !== wanted;
  const text = inFlight?.text ?? editor.value;
  inFlight = null;
  show(answer, text);
  if (changed) send();
}

const urlOf = (svg: string) => URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
let complaint = 0;

function show(answer: Answer, text: string): void {
  clearTimeout(complaint);
  if (answer.kind === "drawn") {
    complain([]);
    put(answer, text);
    return;
  }
  keepFile(null);
  if (answer.kind === "failed") {
    complain([]);
    stage({ name: "failed", why: answer.why });
    return;
  }
  if (text.trim() === "") {
    complain([]);
    stage({ name: "blank" });
    return;
  }
  const tell = () => {
    complain(answer.problems);
    stage({ name: image.hidden ? "broken" : "old" });
  };
  if (problems.length > 0 || desk.dataset.state === "waiting") tell();
  else complaint = window.setTimeout(tell, MISTAKE_DELAY_MS);
}

function put(drawn: Figure, text: string): void {
  shownFor = text;
  overlay.setAttribute("viewBox", `0 0 ${drawn.width} ${drawn.height}`);
  place(drawn.marks);
  radio("style", style ?? drawn.style)!.checked = true;
  warnings.replaceChildren(...drawn.warnings.map((warning) => make("li", {}, ...explained(`warning: ${warning}`, warning))));
  const givenFigureIsBetter = !drawn.file && text === givenText && drawn.style === "sketch";
  if (givenFigureIsBetter) {
    stage({ name: "waiting" });
    return;
  }
  givenText = null;
  if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
  image.src = urlOf(drawn.preview);
  image.alt = drawn.title || say.untitled;
  image.width = drawn.width;
  image.height = drawn.height;
  image.hidden = false;
  document.documentElement.style.setProperty("--width", String(drawn.width));
  document.documentElement.style.setProperty("--height", String(drawn.height));
  keepFile(drawn.file);
  stage({ name: drawn.file ? "current" : "draft" });
  measure();
}

function keepFile(svg: string | null): void {
  if (download.href.startsWith("blob:")) URL.revokeObjectURL(download.href);
  if (svg) {
    download.href = urlOf(svg);
    download.removeAttribute("role");
    download.removeAttribute("aria-disabled");
  } else {
    download.removeAttribute("href");
    download.setAttribute("role", "link");
    download.setAttribute("aria-disabled", "true");
  }
}

let problems: { line: number; message: string }[] = [];
const explained = (text: string, bare: string, line?: number) => {
  const meaning = explain(bare, line);
  return [...(meaning ? [make("span", { className: "meaning", textContent: meaning })] : []), make("span", { className: "original", lang: "en", textContent: text })];
};
function complain(found: typeof problems): void {
  problems = found;
  editor.setAttribute("aria-invalid", String(found.length > 0));
  desk.toggleAttribute("data-wrong", found.length > 0);
  mistakes.replaceChildren(
    ...(found.length > 0
      ? [
          make("p", { textContent: say.mistakes(new Set(found.map(({ line }) => line)).size) }),
          make("ul", {}, ...found.map(({ line, message: text }) => make("li", {}, make("button", { type: "button", onclick: () => goTo(line) }, ...explained(`line ${line}: ${text}`, text, line))))),
        ]
      : []),
  );
  paint();
}

const lines = () => editor.value.split("\n");
const startOf = (line: number) => lines().slice(0, line - 1).reduce((at, text) => at + text.length + 1, 0);
const caretLine = () => editor.value.slice(0, editor.selectionStart).split("\n").length;

function goTo(line: number, part?: [number, number]): void {
  const [start, end] = part ?? [lines()[line - 1].length, lines()[line - 1].length];
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(startOf(line) + start, startOf(line) + end);
  attend();
  inkLayer.children[line - 1]?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

let painted: string[] = [];
function paint(): void {
  const wrong = new Set(problems.map(({ line }) => line));
  const now = lines();
  const keys = now.map((text, i) => `${wrong.has(i + 1) ? "!" : " "}${text}`);
  keys.forEach((key, i) => {
    if (key === painted[i]) return;
    const row = make("div", { className: wrong.has(i + 1) ? "wrong" : "" }, ...ink(now[i]).map(([className, textContent]) => make("span", { className, textContent })));
    if (inkLayer.children[i]) inkLayer.children[i].replaceWith(row);
    else inkLayer.append(row);
  });
  while (inkLayer.children.length > now.length) inkLayer.lastElementChild!.remove();
  painted = keys;
  attend();
}

let attended = 0;
function attend(): void {
  const line = caretLine();
  const text = lines()[line - 1];
  const kind = kindOf(text);
  inkLayer.querySelector(".here")?.classList.remove("here");
  inkLayer.children[line - 1]?.classList.add("here");
  help.replaceChildren(...helpFor[kind].split(/`([^`]+)`/).map((part, i) => (i % 2 ? make("code", { textContent: part }) : part)));
  roles.disabled = !["node", "actor", "edge", "msg", "legend"].includes(kind);
  for (const option of roles.querySelectorAll("input")) option.checked = !roles.disabled && option.value === roleOf(text);
  const moved = attended !== line;
  attended = line;
  light();
  if (!moved) return;
  overlay.classList.add("moved");
  reveal();
}

function reveal(): void {
  const shape = overlay.querySelector(".lit")?.getBoundingClientRect();
  if (!shape) return;
  const frame = figure.getBoundingClientRect();
  const short = (low: number, high: number, from: number, to: number) => (low < from ? low - from - 48 : high > to ? high - to + 48 : 0);
  figure.scrollBy({ left: short(shape.left, shape.right, frame.left, frame.right), top: short(shape.top, shape.bottom, frame.top, frame.bottom) });
}

const SVG = "http://www.w3.org/2000/svg";
function place(marks: Mark[]): void {
  overlay.classList.remove("moved");
  overlay.replaceChildren(
    ...marks.map(({ line, hit, path }) => {
      const shape = document.createElementNS(SVG, "path");
      shape.setAttribute("d", path);
      shape.setAttribute("pathLength", "1");
      shape.setAttribute("class", hit ?? "none");
      shape.dataset.line = String(line);
      return shape;
    }),
  );
  light();
}

let pointed = 0;
function light(): void {
  const fits = shownFor === editor.value;
  for (const shape of overlay.querySelectorAll("path")) {
    shape.classList.toggle("lit", fits && Number(shape.dataset.line) === attended);
    shape.classList.toggle("pointed", fits && Number(shape.dataset.line) === pointed);
  }
}
function point(line: number): void {
  if (line === pointed) return;
  inkLayer.children[pointed - 1]?.classList.remove("pointed");
  inkLayer.children[line - 1]?.classList.add("pointed");
  pointed = line;
  light();
}
const lineAt = ({ target }: Event) => (shownFor === editor.value && target instanceof SVGPathElement ? Number(target.dataset.line) : 0);

let typing = 0;
let ownText = "";
const exampleIn = (): Example | undefined => EXAMPLES.find((name) => TEXTS[lang][name] === editor.value);

function changed(): void {
  const example = exampleIn();
  if (!example && editor.value.trim() !== "") ownText = editor.value;
  for (const button of gallery) {
    if (button.dataset.example === example) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  back.hidden = !example || ownText === "";
  link.textContent = "";
  shared.textContent = "";
  paint();
  clearTimeout(typing);
  typing = window.setTimeout(draw, 150);
}

function typeUndoably(text: string, from = 0, to = editor.value.length): void {
  const focused = document.activeElement;
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(from, to);
  // Deprecated, but the only way to set text that undo takes back.
  document.execCommand(text === "" ? "delete" : "insertText", false, text);
  if (focused instanceof HTMLElement && focused !== document.body) focused.focus({ preventScroll: true });
}

function caretToBox(): void {
  const line = lines().findIndex((text) => kindOf(text) === "node" && roleOf(text) === "main") + 1 || lines().findIndex((text) => ["node", "actor"].includes(kindOf(text))) + 1;
  const at = line ? startOf(line) + lines()[line - 1].length : 0;
  editor.setSelectionRange(at, at);
  attend();
}

const encoded = (text: string) => btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

function readLink(): { text: string; style: Style | undefined; mode: Mode | undefined } | null {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const data = parameters.get("text");
  const example = EXAMPLES.find((name) => name === parameters.get("example"));
  if (!data && !example) return null;
  const name = parameters.get("style");
  const picked = STYLES.find((option) => option === name);
  if (name !== null && !picked) throw new Error("unknown style");
  const seen = (["light", "dark"] as const).find((option) => option === parameters.get("mode"));
  if (!data) return { text: TEXTS[lang][example!], style: picked, mode: seen };
  // A character takes at most three bytes, and those take four letters.
  if (data.length > MAX_CHARACTERS * 4) throw new Error("too long");
  const bytes = Uint8Array.from(atob(data.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.length > MAX_CHARACTERS) throw new Error("too long");
  return { text, style: picked, mode: seen };
}

function openLink(set: (text: string) => void): void {
  try {
    const found = readLink();
    if (!found) return;
    style = found.style;
    if (found.mode) see(found.mode);
    if (found.text !== givenText || (style ?? "sketch") !== "sketch") {
      givenText = null;
      image.hidden = true;
      keepFile(null);
      stage({ name: "waiting" });
    }
    set(found.text);
  } catch {
    link.textContent = say.badLink;
  }
}

function see(next: Mode): void {
  mode = next;
  desk.dataset.mode = mode;
  radio("mode", mode)!.checked = true;
}

function measure(): void {
  const shrunk = image.clientWidth < Number(document.documentElement.style.getPropertyValue("--width") || image.getAttribute("width")) * 0.9;
  const full = desk.hasAttribute("data-full");
  zoom.hidden = !full && !shrunk;
  zoom.textContent = full ? say.fit : words.enlarge;
  zoom.setAttribute("aria-pressed", String(full));
  const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = figure;
  const more = { left: scrollLeft > 4, right: scrollWidth - clientWidth - scrollLeft > 4, up: scrollTop > 4, down: scrollHeight - clientHeight - scrollTop > 4 };
  figure.dataset.more = Object.entries(more).flatMap(([side, is]) => (is ? side : [])).join(" ");
}

async function copy(button: HTMLButtonElement, text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }
  const before = button.dataset.label ?? button.textContent!;
  button.dataset.label = before;
  button.textContent = say.copied;
  button.classList.add("done");
  clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(
    window.setTimeout(() => {
      button.textContent = before;
      button.classList.remove("done");
    }, 2_000),
  );
  return true;
}

editor.addEventListener("input", changed);
editor.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  const line = lines()[caretLine() - 1].slice(0, editor.selectionStart - startOf(caretLine()));
  if (kindOf(line) !== "lane") return;
  event.preventDefault();
  document.execCommand("insertText", false, "\n  ");
});
document.addEventListener("selectionchange", () => document.activeElement === editor && attend());

for (const button of gallery) {
  button.addEventListener("click", () => {
    typeUndoably(TEXTS[lang][button.dataset.example as Example]);
    caretToBox();
    desk.scrollIntoView({ block: "nearest" });
  });
}
back.addEventListener("click", () => {
  typeUndoably(ownText);
  editor.focus();
});
act.addEventListener("click", () => {
  if (desk.dataset.state !== "blank") return draw();
  typeUndoably(starter);
  caretToBox();
  editor.focus();
});
for (const option of document.querySelectorAll<HTMLInputElement>("input[name=style]")) {
  option.addEventListener("change", () => {
    style = option.value as Style;
    draw();
  });
}
for (const option of document.querySelectorAll<HTMLInputElement>("input[name=mode]")) {
  option.addEventListener("change", () => {
    see(option.value as Mode);
    draw();
  });
}
roles.addEventListener("change", ({ target }) => {
  const line = caretLine();
  const text = lines()[line - 1];
  const at = editor.selectionStart - startOf(line);
  const next = recolored(text, (target as HTMLInputElement).value);
  typeUndoably(next, startOf(line), startOf(line) + text.length);
  editor.setSelectionRange(startOf(line) + Math.min(at, next.length), startOf(line) + Math.min(at, next.length));
  attend();
});

overlay.addEventListener("pointermove", (event) => point(lineAt(event)));
overlay.addEventListener("pointerleave", () => point(0));
overlay.addEventListener("click", (event) => {
  const line = lineAt(event);
  if (line) goTo(line, wordsOf(lines()[line - 1]));
});
figure.addEventListener("scroll", measure, { passive: true });
const sizes = new ResizeObserver(measure);
sizes.observe(figure);
sizes.observe(image);
zoom.addEventListener("click", () => {
  desk.toggleAttribute("data-full");
  measure();
});

share.addEventListener("click", async () => {
  shared.textContent = "";
  if (editor.value.length > MAX_CHARACTERS) {
    shared.textContent = say.notShared;
    return;
  }
  history.replaceState(null, "", `#${style ? `style=${style}&` : ""}text=${encoded(editor.value)}`);
  if (!(await copy(share, location.href))) shared.textContent = say.notCopied;
});
for (const button of document.querySelectorAll<HTMLButtonElement>(".command button")) {
  const code = button.previousElementSibling!;
  button.addEventListener("click", async () => {
    if (!(await copy(button, code.textContent!))) getSelection()!.selectAllChildren(code);
  });
}
addEventListener("hashchange", () => openLink((text) => {
  typeUndoably(text);
  caretToBox();
}));

see(mode);
stage({ name: "waiting" });
openLink((text) => {
  editor.value = text;
  changed();
});
const typedBeforeThisRan = editor.value !== editor.defaultValue;
if (typedBeforeThisRan) changed();
else paint();
if (document.activeElement !== editor) caretToBox();
measure();
draw();

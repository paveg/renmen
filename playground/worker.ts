import { compose, parse, ParseError, svgOf } from "../src/index.ts";
import { charsByFace, toSvg } from "../src/svg.ts";
import { plain } from "../src/text.ts";
import type { Face } from "../src/theme.ts";
import { FontNeeded, fonts } from "./host.ts";
import { OUTLINES_APART, partOf } from "./letters.ts";
import { marksOf } from "./marks.ts";
import { MAX_CHARACTERS, type Answer, type Reply, type Request } from "./protocol.ts";

const post = (reply: Reply) => postMessage(reply);
const here = new Set<string>();

function draw({ text, style: wanted, mode }: Request): Answer {
  const diagram = parse(text);
  const composition = compose(diagram, { style: wanted });
  const { scene, warnings } = composition;
  const style = wanted ?? diagram.settings.style ?? "sketch";
  const [title, description] = [plain(diagram.title), plain(diagram.lead)];
  const missing = outlinesFor(charsByFace(scene)).filter((file) => !here.has(file));
  if (missing.length > 0) void loadOutlines(missing);
  return {
    kind: "drawn",
    title,
    style,
    width: scene.width,
    height: scene.height,
    marks: marksOf(text, diagram, scene, style),
    preview: missing.length > 0 ? toSvg(scene, { title, description, style, mode, background: false, embedFonts: false }) : svgOf(diagram, composition, { style, mode }),
    file: missing.length > 0 ? null : svgOf(diagram, composition, { style, background: true }),
    warnings,
  };
}

const outlinesFor = (used: Map<Face, string>) =>
  [...used].flatMap(([face, chars]) => (OUTLINES_APART[face] ? [...new Set(Array.from(chars, partOf))].map((part) => `${OUTLINES_APART[face]}.${part}`) : []));

let loading = false;
async function loadOutlines(files: string[]): Promise<void> {
  if (loading) return;
  loading = true;
  let loaded = true;
  try {
    const parts = await fetched(files);
    files.forEach((file, i) => {
      const font = fonts.get(file.replace(/\.\w+$/, ""))!;
      for (let at = 0; at < font.length; at++) font[at] |= parts[i][at];
      here.add(file);
    });
  } catch {
    loaded = false;
  }
  loading = false;
  post({ kind: "letters", loaded });
}

async function fetched(files: string[]): Promise<Buffer[]> {
  let [received, total] = [0, 0];
  post({ kind: "loading", received, total });
  const responses = await Promise.all(files.map((file) => fetch(`fonts/${file}.gz`)));
  for (const { ok, status, headers } of responses) {
    if (!ok) throw new Error(`${status}`);
    total += Number(headers.get("content-length"));
  }
  return Promise.all(
    responses.map(async ({ body }) => {
      const counted = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, controller) {
          received += chunk.length;
          post({ kind: "loading", received, total });
          controller.enqueue(chunk);
        },
      });
      return Buffer.from(await new Response(body!.pipeThrough(counted).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    }),
  );
}

async function answer(request: Request): Promise<Answer> {
  if (request.text.length > MAX_CHARACTERS) return { kind: "failed", why: "long" };
  for (;;) {
    post({ kind: "busy" });
    try {
      return draw(request);
    } catch (error) {
      if (error instanceof ParseError) return { kind: "mistakes", problems: error.problems };
      if (!(error instanceof FontNeeded)) return { kind: "failed", why: "unknown" };
      try {
        const [font] = await fetched([error.file]);
        fonts.set(error.file, font);
      } catch {
        return { kind: "failed", why: "letters" };
      }
    }
  }
}

onmessage = async ({ data }: MessageEvent<Request>) => post(await answer(data));

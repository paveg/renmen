import { compose, parse, ParseError, svgOf } from "../src/index.ts";
import { plain } from "../src/text.ts";
import { FontNeeded, fonts } from "./host.ts";
import { MAX_CHARACTERS, type Answer, type Reply, type Request } from "./protocol.ts";

const post = (reply: Reply) => postMessage(reply);

function draw({ text, style, mode }: Request): Answer {
  const diagram = parse(text);
  const composition = compose(diagram, { style });
  return {
    kind: "drawn",
    title: plain(diagram.title),
    style: style ?? diagram.settings.style ?? "sketch",
    preview: svgOf(diagram, composition, { style, mode, background: true }),
    file: svgOf(diagram, composition, { style, background: true }),
    warnings: composition.warnings,
  };
}

async function load(file: string): Promise<void> {
  post({ kind: "loading", received: 0, total: 0 });
  const response = await fetch(`fonts/${file}.gz`);
  if (!response.ok) throw new Error(`${response.status}`);
  const total = Number(response.headers.get("content-length"));
  let received = 0;
  const counted = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      received += chunk.length;
      post({ kind: "loading", received, total });
      controller.enqueue(chunk);
    },
  });
  const font = response.body!.pipeThrough(counted).pipeThrough(new DecompressionStream("gzip"));
  fonts.set(file, Buffer.from(await new Response(font).arrayBuffer()));
}

async function answer(request: Request): Promise<Answer> {
  if (request.text.length > MAX_CHARACTERS) return { kind: "failed", message: `描けるのは${MAX_CHARACTERS.toLocaleString()}文字までです。` };
  for (;;) {
    post({ kind: "busy" });
    try {
      return draw(request);
    } catch (error) {
      if (error instanceof ParseError) return { kind: "mistakes", problems: error.problems };
      if (!(error instanceof FontNeeded)) return { kind: "failed", message: `図を描けませんでした（${String(error)}）。` };
      try {
        await load(error.file);
      } catch {
        return { kind: "failed", message: "文字の形を読み込めませんでした。接続を確かめてからテキストを編集すると、もう一度読み込みます。" };
      }
    }
  }
}

onmessage = async ({ data }: MessageEvent<Request>) => post(await answer(data));

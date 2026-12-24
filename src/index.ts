import { layoutFlow, type Direction } from "./layout/flow.ts";
import { layoutSequence } from "./layout/sequence.ts";
import { parse, ParseError, type Diagram } from "./parse.ts";
import { toPng } from "./png.ts";
import type { Scene } from "./scene.ts";
import { charsByFace, toSvg } from "./svg.ts";
import { drawable, MissingGlyph, plain, setIn } from "./text.ts";
import { TYPE, type KeyPlace, type Mode, type Style } from "./theme.ts";

export { parse, ParseError, type Diagram } from "./parse.ts";
export { KEY_PLACES, STYLES } from "./theme.ts";
export type { Direction, KeyPlace, Mode, Scene, Style };

/** Below this, in px, the smallest text is reported as too small to read. */
export const READABLE = 11;
/** From this size up, larger text is not worth a taller diagram. */
const COMFORTABLE = 13;

export interface LayoutOptions {
  /** Width in px of the column the diagram will be shown in. */
  fit?: number;
  direction?: Direction | "auto";
  /** These two default to what the file sets. */
  style?: Style | undefined;
  legend?: KeyPlace | undefined;
}
export interface Composition {
  scene: Scene;
  /** Size in px of the smallest text once the diagram is scaled to `fit`. */
  smallest: number;
  warnings: string[];
}

/** Lay the diagram out several ways and keep the shortest that is shown near full size at `fit`, or else the one with the largest text. */
export function compose(diagram: Diagram, options: LayoutOptions = {}): Composition {
  try {
    return setIn(options.style ?? diagram.settings.style ?? "sketch", () => composed(diagram, options));
  } catch (error) {
    if (!(error instanceof MissingGlyph)) throw error;
    throw new ParseError(
      diagram.source.flatMap((text, i) =>
        text.trimStart().startsWith("#") ? [] : [...new Set(text)].filter((char) => !drawable(char)).map((char) => ({ line: i + 1, message: new MissingGlyph(char).message })),
      ),
    );
  }
}

function composed(diagram: Diagram, { fit = 768, direction = "auto", legend = diagram.settings.legend ?? "auto" }: LayoutOptions): Composition {
  const directions: Direction[] = direction === "auto" ? ["right", "down"] : [direction];
  const measures = [216, 184, 152];
  const scenes =
    diagram.kind === "sequence"
      ? measures.map((measure) => layoutSequence(diagram, { measure }))
      : directions.flatMap((way) => measures.map((measure) => layoutFlow(diagram, { direction: way, measure, legend })));
  const sized = scenes.map((scene) => ({ scene, smallest: TYPE.body * Math.min(1, fit / scene.width) }));
  const best = sized.reduce((a, b) => {
    const [now, then] = [Math.min(b.smallest, COMFORTABLE), Math.min(a.smallest, COMFORTABLE)];
    return now > then || (now === then && b.scene.height < a.scene.height) ? b : a;
  });
  const warnings =
    best.smallest < READABLE
      ? [`the smallest text is ${best.smallest.toFixed(1)}px when shown ${fit}px wide (the diagram is ${best.scene.width}px); split it, or shorten its labels`]
      : [];
  return { ...best, warnings };
}

export interface RenderOptions extends LayoutOptions {
  mode?: Mode | "auto";
  background?: boolean;
}

export function svgOf(diagram: Diagram, composition: Composition, options: RenderOptions = {}): string {
  return toSvg(composition.scene, {
    title: plain(diagram.title),
    description: plain(diagram.lead),
    style: options.style ?? diagram.settings.style ?? "sketch",
    mode: options.mode ?? "auto",
    background: options.background ?? false,
    embedFonts: true,
  });
}

export interface PngOptions extends RenderOptions {
  mode?: Mode;
  scale?: number;
}

export function pngOf(diagram: Diagram, { scene }: Composition, options: PngOptions = {}): Promise<Uint8Array> {
  const svg = toSvg(scene, {
    title: "",
    description: "",
    style: options.style ?? diagram.settings.style ?? "sketch",
    mode: options.mode ?? "light",
    background: options.background ?? true,
    embedFonts: false,
  });
  return toPng(svg, charsByFace(scene), scene, options.scale ?? 2);
}

export async function renderSvg(source: string, options: RenderOptions = {}): Promise<Composition & { svg: string }> {
  const diagram = parse(source);
  const composition = compose(diagram, options);
  return { ...composition, svg: svgOf(diagram, composition, options) };
}

export async function renderPng(source: string, options: PngOptions = {}): Promise<Composition & { png: Uint8Array }> {
  const diagram = parse(source);
  const composition = compose(diagram, options);
  return { ...composition, png: await pngOf(diagram, composition, options) };
}

import { layoutFlow, type Direction } from "./layout/flow.ts";
import { layoutSequence } from "./layout/sequence.ts";
import { parse, type Diagram } from "./parse.ts";
import { toPng } from "./png.ts";
import type { Scene } from "./scene.ts";
import { charsByFace, toSvg } from "./svg.ts";
import { plain, setIn } from "./text.ts";
import { TYPE, type KeyPlace, type Mode, type Style, type Typeface } from "./theme.ts";

export { parse, ParseError, type Diagram } from "./parse.ts";
export { KEY_PLACES, STYLES, TYPEFACES } from "./theme.ts";
export type { Direction, KeyPlace, Mode, Scene, Style, Typeface };

/** Below this, in px, the smallest text is reported as too small to read. */
export const READABLE = 11;
/** From this size up, larger text is not worth a taller diagram. */
const COMFORTABLE = 13;

export interface LayoutOptions {
  /** Width in px of the column the diagram will be shown in. */
  fit?: number;
  direction?: Direction | "auto";
  /** These two, and `style`, default to what the file sets. */
  font?: Typeface | undefined;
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
  return setIn(options.font ?? diagram.settings.font ?? "klee", () => composed(diagram, options));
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
  style?: Style | undefined;
  mode?: Mode | "auto";
  background?: boolean;
}

export async function renderSvg(source: string, options: RenderOptions = {}): Promise<Composition & { svg: string }> {
  const diagram = parse(source);
  const composition = compose(diagram, options);
  const svg = await toSvg(composition.scene, {
    title: plain(diagram.title),
    description: plain(diagram.lead),
    style: options.style ?? diagram.settings.style ?? "sketch",
    mode: options.mode ?? "auto",
    background: options.background ?? false,
    embedFonts: true,
  });
  return { ...composition, svg };
}

export async function renderPng(source: string, options: RenderOptions & { mode?: Mode; scale?: number } = {}): Promise<Composition & { png: Uint8Array }> {
  const diagram = parse(source);
  const composition = compose(diagram, options);
  const svg = await toSvg(composition.scene, {
    title: "",
    description: "",
    style: options.style ?? diagram.settings.style ?? "sketch",
    mode: options.mode ?? "light",
    background: options.background ?? true,
    embedFonts: false,
  });
  return { ...composition, png: await toPng(svg, charsByFace(composition.scene).keys(), options.scale ?? 2) };
}

import type { ParseError } from "../src/index.ts";
import type { Mode, Style } from "../src/theme.ts";

export const MAX_CHARACTERS = 20_000;

export interface Request {
  text: string;
  style?: Style | undefined;
  mode: Mode;
}
export type Answer =
  | { kind: "drawn"; title: string; style: Style; preview: string; file: string; warnings: string[] }
  | { kind: "mistakes"; problems: ParseError["problems"] }
  | { kind: "failed"; message: string };
export type Progress = { kind: "busy" } | { kind: "loading"; received: number; total: number };
export type Reply = Progress | Answer;

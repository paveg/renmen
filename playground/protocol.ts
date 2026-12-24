import type { ParseError } from "../src/index.ts";
import type { Mode, Style } from "../src/theme.ts";

export const MAX_CHARACTERS = 20_000;

export interface Request {
  text: string;
  style?: Style | undefined;
  mode: Mode;
}
export interface Mark {
  line: number;
  hit: "area" | "line" | null;
  path: string;
}
export interface Figure {
  title: string;
  style: Style;
  width: number;
  height: number;
  marks: Mark[];
  preview: string;
  file: string | null;
  warnings: string[];
}
export type Failure = "long" | "slow" | "program" | "letters" | "unknown";
export type Answer = ({ kind: "drawn" } & Figure) | { kind: "mistakes"; problems: ParseError["problems"] } | { kind: "failed"; why: Failure };
export type Progress = { kind: "busy" } | { kind: "loading"; received: number; total: number };
export type Reply = Progress | Answer | { kind: "letters"; loaded: boolean };

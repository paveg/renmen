import type { Face } from "../src/theme.ts";

export const OUTLINES_APART: Partial<Record<Face, string>> = { kiwi: "KiwiMaru-Regular.ttf", yomogi: "Yomogi-Regular.ttf" };
export type Part = "common" | "rare";

const decoder = new TextDecoder("euc-jp");
/** Level 1 of JIS X 0208 ends in row 47: the kanji of everyday writing. */
const level1 = new Set(Array.from({ length: 47 * 94 }, (_, i) => decoder.decode(new Uint8Array([161 + Math.floor(i / 94), 161 + (i % 94)]))));

export const partOf = (char: string): Part => (level1.has(char) || !/\p{Script=Han}/u.test(char) ? "common" : "rare");

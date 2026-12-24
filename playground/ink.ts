import { FORMS } from "../src/parse.ts";
import { ROLES } from "../src/theme.ts";

export const KEYWORDS = ["title", "lead", "set", "section", "zone", "lane", "legend", "edge", "actor", "msg", "when"] as const;
export type LineKind = (typeof KEYWORDS)[number] | "node" | "group" | "comment" | "empty";
export type Token = [kind: string, text: string];

const MARK = new RegExp(`(?<code>\`[^\`]*\`)|(?<=\\s)@(?<role>${Object.keys(ROLES).join("|")})(?=\\s|$)|(?<form>(?<=\\s)\\[(?:${FORMS.join("|")})\\])(?=\\s|$)|(?<sign>->|(?<=\\s)(?:\\|\\|?|~)(?=\\s|$))`, "g");

export function kindOf(line: string): LineKind {
  if (line.trim() === "") return "empty";
  if (line.trimStart().startsWith("#")) return "comment";
  const word = /\S+/.exec(line)![0];
  if (/^\s/.test(line)) return word === "group" ? "group" : "node";
  return KEYWORDS.find((keyword) => keyword === word) ?? "empty";
}

export function ink(line: string): Token[] {
  const kind = kindOf(line);
  if (kind === "comment") return [["comment", line]];
  const head = kind === "empty" ? "" : /^\s*\S+/.exec(line)![0];
  const tokens: Token[] = head ? [[kind === "node" ? "id" : "keyword", head]] : [];
  let at = head.length;
  for (const match of line.matchAll(MARK)) {
    if (match.index < at) continue;
    if (match.index > at) tokens.push(["", line.slice(at, match.index)]);
    const { code, role, form } = match.groups!;
    tokens.push([code ? "code" : role ? `role ${role}` : form ? "form" : "sign", match[0]]);
    at = match.index + match[0].length;
  }
  if (at < line.length) tokens.push(["", line.slice(at)]);
  return tokens;
}

export function wordsOf(line: string): [start: number, end: number] {
  const kind = kindOf(line);
  const lead = kind === "node" ? /^\s*\S+\s*/ : kind === "actor" ? /^actor\s+\S+\s*/ : /^[^:]*(?::\s*|$)/;
  const start = lead.exec(line)?.[0].length ?? line.length;
  const rest = line.slice(start);
  const end = kind === "node" || kind === "actor" ? rest.search(/\s*(?:\||\s[@~]|\s\[[a-z]+\]|$)/) : rest.search(/(?:\s+(?:~|@[\w-]+))*\s*$/);
  return [start, start + end];
}

const TAIL = /(?:\s+(?:~|@[\w-]+|\[[a-z]+\]))*\s*$/;
export function recolored(line: string, role: string): string {
  const bare = line.replace(/\s+@[\w-]+(?=\s|$)/g, (mark, at: number) => (TAIL.test(line.slice(at)) && !line.slice(at).replace(TAIL, "").trim() ? "" : mark)).trimEnd();
  if (role === "base") return bare;
  const dash = /\s+~$/.exec(bare)?.[0] ?? "";
  return `${bare.slice(0, bare.length - dash.length)} @${role}${dash}`;
}
export const roleOf = (line: string): string => /\s@([\w-]+)/.exec(TAIL.exec(line)![0])?.[1] ?? "base";

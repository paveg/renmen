import { KEY_PLACES, ROLES, STYLES, type KeyPlace, type Role, type Style } from "./theme.ts";

export const FORMS = ["decision", "store", "person", "pill"] as const;
export type Form = (typeof FORMS)[number] | "box";

export interface Item {
  id: string;
  title: string;
  sub: string;
  /** An explanation set beside the box rather than in it. */
  note: string;
  role: Role;
  dashed: boolean;
  form: Form;
}
export interface FlowNode extends Item {
  section: number;
  lane: number;
  /** Index into the lane's groups, or -1. */
  group: number;
}
export interface Lane {
  title: string;
  sub: string;
  panel: boolean;
  /** Index into the section's zones, or -1. */
  zone: number;
  /** Labels of the boundaries drawn around runs of its nodes. */
  groups: string[];
  nodes: FlowNode[];
}
export interface Edge {
  from: FlowNode;
  to: FlowNode;
  role: Role;
  dashed: boolean;
  label: string;
}
export interface Section {
  title: string;
  /** Labels of the boundaries drawn around runs of lanes. */
  zones: string[];
  lanes: Lane[];
  edges: Edge[];
}
export interface Legend {
  role: Role;
  dashed: boolean;
  text: string;
}
export interface Message {
  from: number;
  to: number;
  text: string;
  role: Role;
  dashed: boolean;
  /** Index into the cases, or -1. */
  when: number;
}
/** What a file can set about its own look. */
export interface Settings {
  style?: Style;
  legend?: KeyPlace;
}
const SETTINGS = { style: STYLES, legend: KEY_PLACES };
interface Head {
  title: string;
  lead: string;
  settings: Settings;
  /** The lines it was read from, to name one in an error. */
  source: string[];
}
export interface Flow extends Head {
  kind: "flow";
  sections: Section[];
  legend: Legend[];
}
export interface Sequence extends Head {
  kind: "sequence";
  actors: Item[];
  messages: Message[];
  /** Conditions under which runs of messages happen. */
  cases: string[];
}
export type Diagram = Flow | Sequence;

export interface Problem {
  line: number;
  message: string;
}
/** Everything wrong with a file, one line of the message for each. */
export class ParseError extends Error {
  readonly problems: Problem[];
  constructor(problems: Problem[]) {
    super(problems.map(({ line, message }) => `line ${line}: ${message}`).join("\n"));
    this.problems = problems;
  }
}
/** Ends the reading of a line whose problem is noted, or follows from one that is. */
class Skip extends Error {}
const KEYWORDS = ["title", "lead", "set", "section", "zone", "lane", "legend", "edge", "actor", "msg", "when"];

/** Take the trailing `~` (dashed), `@role` and `[form]` marks off a line. */
function marks(text: string): { rest: string; role: string | null; dashed: boolean; form: string | null } {
  let rest = text;
  let role: string | null = null;
  let dashed = false;
  let form: string | null = null;
  for (;;) {
    const match = /^(.*?)(?:^|\s+)(~|@[\w-]+|\[[a-z]+\])$/s.exec(rest);
    if (!match) return { rest, role, dashed, form };
    rest = match[1];
    if (match[2] === "~") dashed = true;
    else if (match[2].startsWith("[")) form ??= match[2].slice(1, -1);
    else role ??= match[2].slice(1);
  }
}

/** The marks of a line. On an edge or a message they may also come before the label: `edge a -> b @ok ~ : label`. */
function lineMarks(text: string): ReturnType<typeof marks> {
  const all = marks(text);
  const colon = /^(edge|msg)\s/.test(text) ? all.rest.indexOf(":") : -1;
  if (colon < 0) return all;
  const link = marks(all.rest.slice(0, colon).trimEnd());
  return { rest: `${link.rest} ${all.rest.slice(colon)}`, role: all.role ?? link.role, dashed: all.dashed || link.dashed, form: all.form ?? link.form };
}

const halves = (text: string): [string, string] => {
  const [title, ...sub] = text.split(/\s*\|\s*/);
  return [title.trim(), sub.join(" | ").trim()];
};

export function parse(source: string): Diagram {
  // A byte order mark is no indent, a tab is a space, and a letter typed apart from its marks (か and ゛) is one letter.
  const lines = source
    .replace(/^\uFEFF/, "")
    .replaceAll("\t", " ")
    .replace(/[\p{Script=Latin}\p{Script=Hiragana}\p{Script=Katakana}]\p{M}+/gu, (letter) => letter.normalize("NFC"))
    .split(/\r?\n/);
  let kind: Diagram["kind"] | null = null;
  const head: Head = { title: "", lead: "", settings: {}, source: lines };
  const sections: Section[] = [];
  const legend: Legend[] = [];
  const actors: Item[] = [];
  const messages: Message[] = [];
  const cases: string[] = [];
  let inCase = false;
  const nodes = new Map<string, FlowNode>();
  /** The line each section, zone, lane and group is on. */
  const lineOf = new Map<string, number>();
  let zoned = false;
  let grouped = false;
  const addSection = (title: string) => {
    sections.push({ title, zones: [], lanes: [], edges: [] });
    zoned = false;
  };

  const problems: Problem[] = [];
  /** Ids on lines with a problem, so that the edges that name them are not reported too. */
  const broken = new Set<string>();
  /** Whether the lane of the nodes that follow may be on a line that could not be read. */
  let lost = false;
  const read = (raw: string, index: number) => {
    const fail = (message: string): never => {
      problems.push({ line: index + 1, message });
      const words = raw.trim().split(/\s+/);
      if (/^\s/.test(raw)) broken.add(words[0]);
      else if (words[0] === "actor") broken.add(words[1]);
      else if (!KEYWORDS.includes(words[0]) || words[0] === "lane") lost = true;
      throw new Skip();
    };
    /** Stop at an id whose own line has a problem. */
    const known = (id: string) => {
      if (broken.has(id)) throw new Skip();
    };
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) return;
    const { rest: text, role: roleName, dashed, form } = lineMarks(raw.trim());
    if (roleName !== null && !Object.hasOwn(ROLES, roleName)) fail(`unknown role @${roleName}; use ${Object.keys(ROLES).map((r) => `@${r}`).join(" ")}`);
    const role = roleName as Role | null;
    const formNames = FORMS.map((name) => `[${name}]`).join(" ");
    if (form !== null && !FORMS.some((name) => name === form)) fail(`unknown form [${form}]; use ${formNames}`);
    const [word, rest] = [/^\S*/.exec(text)![0], text.replace(/^\S*\s*/, "")];
    if (form !== null && !/^\s/.test(raw) && word !== "actor") fail(`[${form}] is the form of a node or an actor`);
    const belongs = (to: Diagram["kind"]) => {
      if (kind !== null && kind !== to) fail(`"${word}" belongs to a ${to} diagram, not a ${kind} one`);
      kind = to;
    };
    const item = (id: string, label: string): Item => {
      const [inside, note = ""] = label.split(/\s*\|\|\s*/);
      const [title, sub] = halves(inside);
      if (title === "") fail(`${id || "this line"} needs a label`);
      if (!/^[\w-]+$/.test(id)) fail(`"${id}" is not an id; use letters, digits, _ and -`);
      return { id, title, sub, note, role: role ?? "base", dashed, form: (form as Form | null) ?? "box" };
    };

    if (/^\s/.test(raw)) {
      const section = sections.at(-1);
      const lane = section?.lanes.at(-1);
      if (lost) {
        broken.add(word);
        return;
      }
      if (!section || !lane) return fail("an indented line is a node, and needs a lane above it");
      if (word === "group") {
        if (grouped && !lane.nodes.some((node) => node.group === lane.groups.length - 1)) fail("the group above has no nodes");
        grouped = rest !== "";
        if (grouped) lineOf.set(`group ${sections.length - 1} ${section.lanes.length - 1} ${lane.groups.push(rest) - 1}`, index + 1);
        return;
      }
      if (nodes.has(word)) fail(`id ${word} is already used`);
      const node: FlowNode = { ...item(word, rest), section: sections.length - 1, lane: section.lanes.length - 1, group: grouped ? lane.groups.length - 1 : -1 };
      nodes.set(word, node);
      lane.nodes.push(node);
      return;
    }
    switch (word) {
      case "title":
      case "lead":
        head[word] = rest;
        return;
      case "set": {
        const [name, value] = rest.split(/\s+/);
        if (!Object.hasOwn(SETTINGS, name)) return fail(`no setting "${name}"; use ${Object.keys(SETTINGS).join(", ")}`);
        const allowed: readonly string[] = SETTINGS[name as keyof Settings];
        if (!allowed.includes(value)) fail(`set ${name} to ${allowed.join(", ")}`);
        Object.assign(head.settings, { [name]: value });
        return;
      }
      case "section":
        belongs("flow");
        addSection(rest);
        lineOf.set(`section ${sections.length - 1}`, index + 1);
        return;
      case "zone": {
        belongs("flow");
        if (sections.length === 0) addSection("");
        const section = sections.at(-1)!;
        if (zoned && !section.lanes.some((lane) => lane.zone === section.zones.length - 1)) fail("the zone above has no lanes");
        zoned = rest !== "";
        if (zoned) lineOf.set(`zone ${sections.length - 1} ${section.zones.push(rest) - 1}`, index + 1);
        return;
      }
      case "lane": {
        belongs("flow");
        lost = false;
        if (sections.length === 0) addSection("");
        const [title, sub] = halves(rest);
        const section = sections.at(-1)!;
        section.lanes.push({ title, sub, panel: dashed, zone: zoned ? section.zones.length - 1 : -1, groups: [], nodes: [] });
        lineOf.set(`lane ${sections.length - 1} ${section.lanes.length - 1}`, index + 1);
        grouped = false;
        return;
      }
      case "legend":
        belongs("flow");
        legend.push({ role: role ?? "base", dashed, text: rest });
        return;
      case "edge": {
        belongs("flow");
        const match = /^([^:]+?->[^:]+?)\s*(?::\s*(.*))?$/.exec(rest);
        if (!match) return fail('an edge is "edge a b -> c d : label"');
        const find = (names: string) =>
          names.split(/[,\s]+/).map((id) => {
            known(id);
            return nodes.get(id) ?? fail(`no node ${id}; define it in a lane above`);
          });
        const stops = match[1].split("->").map((names) => names.trim());
        if (stops.includes("")) return fail('an edge is "edge a b -> c d : label"');
        if (stops.length > 2 && match[2]) fail("a label needs an edge of its own; write each arrow on its line");
        const ends = stops.map(find);
        const pairs = ends.slice(1).flatMap((to, i) => ends[i].flatMap((from) => to.map((node) => [from, node] as const)));
        for (const [from, to] of pairs) {
          if (from.section !== to.section) fail(`${from.id} and ${to.id} are in different sections`);
          if (from === to) fail(`${from.id} points at itself`);
          const edges = sections[from.section].edges;
          if (edges.some((edge) => edge.from === from && edge.to === to)) fail(`${from.id} -> ${to.id} is already drawn`);
          edges.push({ from, to, role: role ?? "base", dashed, label: match[2] ?? "" });
        }
        return;
      }
      case "actor": {
        belongs("sequence");
        const id = /^\S*/.exec(rest)![0];
        if (actors.some((actor) => actor.id === id)) fail(`id ${id} is already used`);
        actors.push(item(id, rest.slice(id.length).trim()));
        return;
      }
      case "msg": {
        belongs("sequence");
        const match = /^(\S+)\s*->\s*(\S+?)\s*:\s*(.+)$/.exec(rest);
        if (!match) return fail('a message is "msg a -> b : text"');
        const find = (id: string) => {
          known(id);
          const at = actors.findIndex((actor) => actor.id === id);
          return at >= 0 ? at : fail(`no actor ${id}; define it above`);
        };
        messages.push({ from: find(match[1]), to: find(match[2]), text: match[3], role: role ?? "base", dashed, when: inCase ? cases.length - 1 : -1 });
        return;
      }
      case "when":
        belongs("sequence");
        inCase = rest !== "";
        if (inCase) lineOf.set(`case ${cases.push(rest) - 1}`, index + 1);
        return;
      default:
        fail(`unknown keyword "${word}"; indent it if it is a node`);
    }
  };
  lines.forEach((raw, index) => {
    try {
      read(raw, index);
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
    }
  });
  if (problems.length > 0) throw new ParseError(problems);

  if (kind === "sequence") {
    const empty = cases.findIndex((_, i) => !messages.some((message) => message.when === i));
    if (empty >= 0) throw new ParseError([{ line: lineOf.get(`case ${empty}`)!, message: "this case has no messages" }]);
    return { kind, ...head, actors, messages, cases };
  }
  if (nodes.size === 0) throw new ParseError([{ line: lines.length, message: "nothing to draw: add a lane with nodes, or actors with messages" }]);
  sections.forEach(({ zones, lanes }, s) => {
    const empty = (key: string, message: string) => problems.push({ line: lineOf.get(key) ?? 1, message });
    if (lanes.length === 0) empty(`section ${s}`, "this section has no lanes");
    zones.forEach((_, z) => lanes.some((lane) => lane.zone === z) || empty(`zone ${s} ${z}`, "this zone has no lanes"));
    lanes.forEach((lane, l) => {
      if (lane.nodes.length === 0) empty(`lane ${s} ${l}`, "this lane has no nodes");
      lane.groups.forEach((_, g) => lane.nodes.some((node) => node.group === g) || empty(`group ${s} ${l} ${g}`, "this group has no nodes"));
    });
  });
  if (problems.length > 0) throw new ParseError(problems.sort((a, b) => a.line - b.line));
  return { kind: "flow", ...head, sections, legend };
}

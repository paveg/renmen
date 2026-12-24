import { KEY_PLACES, ROLES, STYLES, TYPEFACES, type KeyPlace, type Role, type Style, type Typeface } from "./theme.ts";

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
}
/** What a file can set about its own look. */
export interface Settings {
  style?: Style;
  font?: Typeface;
  legend?: KeyPlace;
}
const SETTINGS = { style: STYLES, font: TYPEFACES, legend: KEY_PLACES };
interface Head {
  title: string;
  lead: string;
  settings: Settings;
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
}
export type Diagram = Flow | Sequence;

export class ParseError extends Error {
  readonly line: number;
  constructor(line: number, message: string) {
    super(`line ${line}: ${message}`);
    this.line = line;
  }
}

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
  const lines = source.split(/\r?\n/);
  let kind: Diagram["kind"] | null = null;
  const head: Head = { title: "", lead: "", settings: {} };
  const sections: Section[] = [];
  const legend: Legend[] = [];
  const actors: Item[] = [];
  const messages: Message[] = [];
  const nodes = new Map<string, FlowNode>();
  let zoned = false;
  let grouped = false;
  const addSection = (title: string) => {
    sections.push({ title, zones: [], lanes: [], edges: [] });
    zoned = false;
  };

  lines.forEach((raw, index) => {
    const fail = (message: string): never => {
      throw new ParseError(index + 1, message);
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
      if (!section || !lane) return fail("an indented line is a node, and needs a lane above it");
      if (word === "group") {
        if (grouped && !lane.nodes.some((node) => node.group === lane.groups.length - 1)) fail("the group above has no nodes");
        grouped = rest !== "";
        if (grouped) lane.groups.push(rest);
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
        return;
      case "zone": {
        belongs("flow");
        if (sections.length === 0) addSection("");
        const section = sections.at(-1)!;
        if (zoned && !section.lanes.some((lane) => lane.zone === section.zones.length - 1)) fail("the zone above has no lanes");
        zoned = rest !== "";
        if (zoned) section.zones.push(rest);
        return;
      }
      case "lane": {
        belongs("flow");
        if (sections.length === 0) addSection("");
        const [title, sub] = halves(rest);
        const section = sections.at(-1)!;
        section.lanes.push({ title, sub, panel: dashed, zone: zoned ? section.zones.length - 1 : -1, groups: [], nodes: [] });
        grouped = false;
        return;
      }
      case "legend":
        belongs("flow");
        legend.push({ role: role ?? "base", dashed, text: rest });
        return;
      case "edge": {
        belongs("flow");
        const match = /^(.+?)\s*->\s*([^:]+?)\s*(?::\s*(.*))?$/.exec(rest);
        if (!match) return fail('an edge is "edge a b -> c d : label"');
        const find = (names: string) =>
          names.split(/[,\s]+/).map((id) => nodes.get(id) ?? fail(`no node ${id}; define it in a lane above`));
        for (const from of find(match[1])) {
          for (const to of find(match[2])) {
            if (from.section !== to.section) fail(`${from.id} and ${to.id} are in different sections`);
            if (from === to) fail(`${from.id} points at itself`);
            const edges = sections[from.section].edges;
            if (edges.some((edge) => edge.from === from && edge.to === to)) fail(`${from.id} -> ${to.id} is already drawn`);
            edges.push({ from, to, role: role ?? "base", dashed, label: match[3] ?? "" });
          }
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
          const at = actors.findIndex((actor) => actor.id === id);
          return at >= 0 ? at : fail(`no actor ${id}; define it above`);
        };
        messages.push({ from: find(match[1]), to: find(match[2]), text: match[3], role: role ?? "base", dashed });
        return;
      }
      default:
        fail(`unknown keyword "${word}"; indent it if it is a node`);
    }
  });

  if (kind === "sequence") {
    return { kind, ...head, actors, messages };
  }
  const empty = sections.findIndex((section) => section.lanes.length === 0 || section.lanes.some((lane) => lane.nodes.length === 0));
  if (nodes.size === 0) throw new ParseError(lines.length, "nothing to draw: add a lane with nodes, or actors with messages");
  if (sections.some(({ zones, lanes }) => zones.some((_, i) => !lanes.some((lane) => lane.zone === i)))) throw new ParseError(lines.length, "a zone has no lanes");
  if (sections.some(({ lanes }) => lanes.some(({ groups, nodes }) => groups.some((_, i) => !nodes.some((node) => node.group === i))))) throw new ParseError(lines.length, "a group has no nodes");
  if (empty >= 0) throw new ParseError(lines.length, `section ${empty + 1} has a lane with no nodes`);
  return { kind: "flow", ...head, sections, legend };
}

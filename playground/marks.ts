import type { Diagram } from "../src/parse.ts";
import { box, trace } from "../src/pen.ts";
import type { Scene, Shape } from "../src/scene.ts";
import { widthOf } from "../src/text.ts";
import { TYPE, type Style } from "../src/theme.ts";
import { kindOf } from "./ink.ts";
import type { Mark } from "./protocol.ts";

export function marksOf(text: string, diagram: Diagram, { shapes }: Scene, style: Style): Mark[] {
  const marks: Mark[] = [];
  const add = (line: number, hit: Mark["hit"], found: Shape[]) => {
    for (const shape of found) {
      if (shape.type === "stroke") marks.push({ line, hit, path: trace(shape.points, shape.axis, shape.key, style, true) });
      else if (shape.type === "box") marks.push({ line, hit, path: box(shape, shape.key, style, false).fill });
      else if (shape.type === "frame") marks.push({ line, hit, path: box({ ...shape, form: "box" }, shape.key, style, false).fill });
    }
  };
  const keyed = (type: Shape["type"], ...keys: string[]) => shapes.filter((shape) => shape.type === type && "key" in shape && keys.includes(shape.key));
  let [lane, message, zone, section, when] = [0, 0, 0, 0, 0];
  const lanes = diagram.kind === "flow" ? diagram.sections.flatMap((section) => section.lanes) : [];

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const words = raw.trim().split(/\s+/);
    switch (kindOf(raw)) {
      case "title": {
        const titles = shapes.filter((shape) => shape.type === "text").filter(({ size }) => size === TYPE.title);
        if (titles.length === 0) return;
        const { x, y } = titles[0];
        const width = Math.max(...titles.map((title) => widthOf(title.line, title.size, title.weight)));
        const area = { x: x - 8, y: y - 28, width: width + 16, height: titles.at(-1)!.y - y + 40, form: "box" } as const;
        marks.push({ line, hit: null, path: box(area, "title", style, false).fill });
        return;
      }
      case "node":
        return add(line, "area", keyed("box", words[0]));
      case "actor":
        return add(line, "area", keyed("box", words[1]));
      case "lane":
        return add(line, null, keyed("box", ...(lanes[lane++]?.nodes.map(({ id }) => id) ?? [])));
      case "msg":
        return add(line, "line", keyed("stroke", `message${message++}`));
      case "when":
        if (words.length > 1) add(line, null, keyed("frame", `case${when++}`));
        return;
      case "section":
        section += lane > 0 || zone > 0 || section > 0 ? 1 : 0;
        zone = 0;
        return;
      case "zone":
        if (words.length > 1) add(line, null, keyed("frame", `zone${section}.${zone++}`));
        return;
      case "edge": {
        const stops = raw.trim().slice(4).split(":")[0].split("->").map((names) => names.split(/[,\s]+/).filter((name) => /^[\w-]/.test(name)));
        const pairs = new Set(stops.slice(1).flatMap((to, i) => stops[i].flatMap((from) => to.flatMap((id) => [`${from}>${id}`, `${id}>${from}`]))));
        add(line, "line", shapes.filter((shape) => shape.type === "stroke" && pairs.has(edgeOf(shape.key))));
      }
    }
  });
  return marks;
}

function edgeOf(key: string): string {
  const [near, far] = key.split(">").map((end) => end.split(" "));
  const whole = [near, far].find((end) => end && end.length > 1);
  return whole ? `${whole[0]}>${whole[1]}` : key;
}

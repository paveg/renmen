/** Per role and mode: line, fill, text. */
export const ROLES = {
  base: { light: ["#1e1e1e", "#ffffff", "#1e1e1e"], dark: ["#dededa", "#1b1c1e", "#f0f0ec"] },
  main: { light: ["#0b7285", "#cff5fb", "#0a5a69"], dark: ["#5fd3e6", "#0f3239", "#b8f0f8"] },
  ok: { light: ["#177245", "#d5f4e0", "#0f5432"], dark: ["#62cc94", "#12321f", "#aeeec8"] },
  warn: { light: ["#b3540b", "#ffeacb", "#7d3a06"], dark: ["#f0a55c", "#3a2611", "#ffd3a3"] },
  bad: { light: ["#c5302f", "#ffe0dc", "#951d1d"], dark: ["#ff8a80", "#421b19", "#ffc4bd"] },
  ext: { light: ["#6b41c2", "#ebe1ff", "#4a2b8c"], dark: ["#b79bf5", "#2b1f47", "#dccfff"] },
  mute: { light: ["#8a8a86", "#f3f2ef", "#666662"], dark: ["#8c8c88", "#1f1f1f", "#a9a9a4"] },
} as const;
export type Role = keyof typeof ROLES;
export type Mode = "light" | "dark";
/** Shantell Sans has two weights. The Japanese faces have one, which the renderer thickens for bold. */
export type Face = "latin" | "latinBold" | "kiwi" | "yomogi" | "code";
/** The hand it is drawn in: a steady one with Kiwi Maru, or a loose one with Yomogi. Shantell Sans is the Latin of both. */
export const STYLES = ["sketch", "rough"] as const;
export type Style = (typeof STYLES)[number];
/** Inside a loop when one has room for it, or always below the drawing. */
export const KEY_PLACES = ["auto", "below"] as const;
export type KeyPlace = (typeof KEY_PLACES)[number];

export const PAGE = {
  light: { background: "#ffffff", ink: "#1e1e1e", sub: "#4c4c49", panel: "#f8f7f4", edge: "#8f8f8a", rule: "#cfcfca" },
  dark: { background: "#141414", ink: "#f0f0ec", sub: "#bcbcb6", panel: "#1e1e1d", edge: "#777772", rule: "#454542" },
} as const;

/** Text sizes in CSS px. Kanji in a handwritten face close up when small, so nothing goes below 16. */
export const TYPE = { title: 26, section: 21, label: 19, heading: 17, body: 16 } as const;

export function colors(mode: Mode): string {
  const page = PAGE[mode];
  let css = `.t-ink{fill:${page.ink};stroke:${page.ink}}.t-sub{fill:${page.sub};stroke:${page.sub}}.panel{fill:${page.panel}}.frame{stroke:${page.edge}}.rule{stroke:${page.rule}}`;
  for (const [role, { [mode]: tone }] of Object.entries(ROLES)) {
    css += `.t-${role}{fill:${tone[2]};stroke:${tone[2]}}.f-${role}{fill:${tone[1]}}.s-${role}{stroke:${tone[0]}}`;
  }
  return css;
}

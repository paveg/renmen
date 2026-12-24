/** Per role and mode: line, fill, text. */
export const ROLES = {
  base: { light: ["#b9bdc4", "#ffffff", "#1a1a1a"], dark: ["#5a5e64", "#1c1d1f", "#e8e8e6"] },
  main: { light: ["#3b6fd4", "#eef4ff", "#1f4fa0"], dark: ["#6b9bf2", "#18243a", "#a9c7ff"] },
  ok: { light: ["#2f8f5b", "#ecf8f0", "#1c6b3a"], dark: ["#4fb37e", "#13291d", "#8fe0b1"] },
  warn: { light: ["#c9772b", "#fdf3e7", "#8a4a12"], dark: ["#dc9250", "#2f2114", "#f5bd85"] },
  bad: { light: ["#cf4a3f", "#fdefed", "#a32a20"], dark: ["#ef7c72", "#351a18", "#ffb0a8"] },
  ext: { light: ["#8460c9", "#f5f0fd", "#5a3d8a"], dark: ["#a68ae0", "#251c36", "#cfb9fb"] },
  mute: { light: ["#8b9098", "#f4f4f2", "#5c5c5c"], dark: ["#83878e", "#1f1f1f", "#a3a3a0"] },
} as const;
export type Role = keyof typeof ROLES;
export type Mode = "light" | "dark";
export type Style = "sketch" | "clean";

export const PAGE = {
  light: { background: "#ffffff", ink: "#1a1a1a", sub: "#5c5c5c", panel: "#f6f6f4", rule: "#dcdcda" },
  dark: { background: "#141414", ink: "#e8e8e6", sub: "#a3a3a0", panel: "#1d1d1d", rule: "#3a3a3a" },
} as const;

/** Text sizes in CSS px. Zen Maru Gothic's Latin is small (x-height 0.48 em), so nothing goes below 13. */
export const TYPE = { title: 20, section: 16, label: 15, heading: 14, body: 13 } as const;

export function colors(mode: Mode): string {
  const page = PAGE[mode];
  let css = `.t-ink{fill:${page.ink}}.t-sub{fill:${page.sub}}.panel{fill:${page.panel}}.rule{stroke:${page.rule}}`;
  for (const [role, { [mode]: tone }] of Object.entries(ROLES)) {
    css += `.t-${role}{fill:${tone[2]}}.f-${role}{fill:${tone[1]}}.s-${role}{stroke:${tone[0]}}.h-${role}{fill:${tone[0]}}`;
  }
  return css;
}

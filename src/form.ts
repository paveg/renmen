import type { Form } from "./parse.ts";

/** Height of the curve on top of a store. */
export const CAP = 7;
/** Height of a diamond over its width. */
const FLAT = 0.56;
/** How much of a diamond's sides the rounding of its tips takes. */
export const BLUNT = 0.08;
/** Height of the figure over a person's name. */
export const FIGURE = 28;

/** The box a form needs so that text of this size, padding included, stays inside its outline. */
export function around(form: Form, width: number, height: number): { width: number; height: number } {
  switch (form) {
    case "decision": {
      // A rectangle fits a diamond when its shares of the two diagonals add up to 1. Keep the diamond flat.
      const text = height - 14;
      const across = width - 20 + text / FLAT;
      return { width: Math.ceil(across), height: Math.ceil(across * FLAT) };
    }
    case "store":
      return { width, height: height + CAP * 2 };
    case "person":
      return { width, height: height + FIGURE };
    case "pill": {
      // The round ends cut the corners of the text: widen by what they take there.
      const radius = height / 2;
      const corner = Math.max(0, radius - 11);
      return { width: Math.ceil(Math.max(height, width - 12 + 2 * (radius - Math.sqrt(radius ** 2 - corner ** 2)))), height };
    }
    case "box":
      return { width, height };
  }
}

/** How far the outline lies inside the box, `offset` along a side from its middle. */
export function inset(form: Form, box: { width: number; height: number }, side: "horizontal" | "vertical", offset: number): number {
  const [along, across] = side === "vertical" ? [box.height / 2, box.width / 2] : [box.width / 2, box.height / 2];
  const far = Math.min(Math.abs(offset), along);
  if (form === "decision") {
    const part = far / along;
    // Near a tip the outline is the parabola that rounds it.
    return (part < BLUNT ? BLUNT / 2 + part ** 2 / (2 * BLUNT) : part) * across;
  }
  if (form === "store" && side === "horizontal") return CAP * (1 - Math.sqrt(1 - (far / along) ** 2));
  if (form === "pill") {
    const radius = Math.min(along, across);
    const past = Math.max(0, far - (along - radius));
    return radius - Math.sqrt(radius ** 2 - past ** 2);
  }
  return 0;
}

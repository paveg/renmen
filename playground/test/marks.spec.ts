import type { Page } from "@playwright/test";
import { button, drawn, editor, example, expect, linkTo, redraw, test } from "./fixtures.ts";

const caretTo = (page: Page, line: number) =>
  editor(page).evaluate((element: HTMLTextAreaElement, line) => {
    const at = element.value.split("\n").slice(0, line).join("\n").length;
    element.focus();
    element.setSelectionRange(at, at);
  }, line);
const lit = (page: Page) => page.locator("#marks .lit");
const selected = (page: Page) => editor(page).evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd));

test("the line with the caret is marked in the figure, and explained", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await expect(lit(page)).toHaveAttribute("data-line", "7");
  await expect(page.locator("#help")).toHaveText(/^A box:/);
  await caretTo(page, 12);
  await expect(lit(page)).toHaveCount(2);
  await expect(page.locator("#help")).toHaveText(/^An arrow between boxes/);
  await caretTo(page, 1);
  await expect(lit(page)).toHaveCount(1);
  await expect(page.locator("#ink .here")).toHaveText("title Uploads never wait for conversion");
});

test("every line that draws something is tied to it, in each example", async ({ page }) => {
  for (const name of ["upload", "signin", "cloud", "checkout", "offline", "notify", "architecture"]) {
    await page.goto("about:blank");
    await page.goto(linkTo(example(name)));
    await drawn(page);
    const tied = await page.locator("#marks path").evaluateAll((all) => [...new Set(all.map((path) => Number((path as SVGPathElement).dataset.line)))].sort((a, b) => a - b));
    const drawing = example(name).split("\n").flatMap((line, i) => (/^(title|zone .|lane|edge|actor|msg|when .)|^\s+\S/.test(line) ? i + 1 : []));
    expect(tied, name).toEqual(drawing);
  }
});

test("a click on a shape selects its words, ready to be typed over", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  const middle = async (line: number) => {
    const box = (await page.locator(`#marks [data-line="${line}"]`).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await middle(5);
  await expect(editor(page)).toBeFocused();
  expect(await selected(page)).toBe("Image API");
  await redraw(page, () => page.keyboard.type("Photos"));
  await expect(editor(page)).toHaveValue(/ {2}api Photos \| `POST/);
  await middle(11);
  await expect(page.locator("#ink .here")).toHaveText("edge app -> api");
});

test("a color goes onto the line, over the one it had", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await caretTo(page, 13);
  await expect(page.getByRole("radio", { name: "Failures" })).toBeChecked();
  await redraw(page, () => page.getByRole("radio", { name: "Watch out" }).click());
  await expect(editor(page)).toHaveValue(/edge queue -> dlq @warn ~\n/);
  await redraw(page, () => page.getByRole("radio", { name: "Ordinary" }).click());
  await expect(editor(page)).toHaveValue(/edge queue -> dlq ~\n/);
  await caretTo(page, 2);
  await expect(page.getByRole("radio", { name: "Watch out" })).toBeDisabled();
});

test("a new line under a lane is indented, for a box", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await redraw(page, async () => {
    await editor(page).fill("");
    await editor(page).pressSequentially("lane\na One\nlane Next\nb Two\nedge a -> b");
  });
  await expect(editor(page)).toHaveValue("lane\n  a One\nlane Next\n  b Two\nedge a -> b");
});

test("an empty editor offers a start", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await editor(page).fill("");
  await expect(page.getByText("A lane, two boxes and an arrow make a diagram.")).toBeVisible();
  await expect(button(page, /^line/)).toHaveCount(0);
  await button(page, "Write a small one").click();
  await drawn(page);
  await expect(editor(page)).toHaveValue(/^title My first diagram/);
});

test("the colored text lies exactly on the text being edited", async ({ page }) => {
  await page.goto("ja/");
  await drawn(page);
  await editor(page).fill(`title ${"日本語 and English `code` @main ".repeat(6)}\nlane\n${" a 箱 | 説明 @ok ~\n".repeat(60)}`);
  const sizes = await editor(page).evaluate((element: HTMLTextAreaElement) => {
    const [text, ink] = [element, document.getElementById("ink")!];
    return { across: text.scrollWidth - ink.scrollWidth, down: text.scrollHeight - ink.scrollHeight, top: text.getBoundingClientRect().top - ink.getBoundingClientRect().top };
  });
  expect(Math.abs(sizes.across)).toBeLessThanOrEqual(1);
  expect(Math.abs(sizes.down)).toBeLessThanOrEqual(1);
  expect(sizes.top).toBe(0);
});

test("text typed before the page's program is there is kept and drawn", async ({ page, context }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/main.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("", { waitUntil: "commit" });
  await editor(page).fill("title Early\nlane\n a B");
  release();
  await drawn(page);
  await expect(page.locator("#image")).toHaveAttribute("alt", "Early");
  await expect(editor(page)).toHaveValue("title Early\nlane\n a B");
  expect(await editor(page).evaluate((element: HTMLTextAreaElement) => element.selectionStart)).toBe("title Early\nlane\n a B".length);
});

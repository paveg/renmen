import { button, downloaded, drawn, editor, example, expect, figure, redraw, test } from "./fixtures.ts";

test("typing changes the figure", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await redraw(page, async () => {
    await editor(page).press("ControlOrMeta+a");
    await editor(page).pressSequentially("title はじめての図\nlane\n a 表");
  });
  await expect(figure(page)).toHaveAttribute("alt", "はじめての図");
  expect(await downloaded(page)).toContain("<title>はじめての図</title>");
});

test("mistakes are listed with their lines, lead to them, and go away", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  const good = "title 図\nlane\n a 表\n b 裏\nedge a -> b";
  await redraw(page, () => editor(page).fill(good));
  await editor(page).fill(`${good}\nedge a -> c\nset style neon`);
  const first = page.getByRole("button", { name: "line 6: no node c; define it in a lane above" });
  await expect(first).toBeVisible();
  await expect(page.getByRole("button", { name: "line 7: set style to sketch, rough" })).toBeVisible();
  await expect(editor(page)).toHaveAttribute("aria-invalid", "true");
  await expect(editor(page)).toHaveAccessibleDescription(/line 6: no node c/);
  await expect(page.getByText("Last version without mistakes")).toBeVisible();
  await expect(page.locator("#ink .wrong")).toHaveText(["edge a -> c", "set style neon"]);
  await expect(page.getByText("Download SVG")).not.toHaveAttribute("href");
  await expect(figure(page)).toHaveAttribute("alt", "図");

  await first.click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("Backspace");
  await redraw(page, async () => {
    await page.keyboard.type("b @ok");
    await expect(page.getByRole("button", { name: /^line 6: a -> b is already drawn/ })).toBeVisible();
    await editor(page).fill(good);
  });
  await expect(page.getByRole("button", { name: /^line / })).toHaveCount(0);
  await expect(editor(page)).toHaveAttribute("aria-invalid", "false");
});

test("warns about text that gets too small", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  const ids = Array.from({ length: 9 }, (_, i) => `a${i}`);
  await redraw(page, () => editor(page).fill([...ids.map((id) => `actor ${id} 受付の窓口`), ...ids.slice(1).map((id, i) => `msg ${ids[i]} -> ${id} : 注文の内容を確かめてから送る`)].join("\n")));
  await expect(page.getByText(/^warning: the smallest text is/)).toBeVisible();
});

test("the text's own style counts until one is picked", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await redraw(page, () => editor(page).fill("set style rough\nlane\n a 表"));
  await expect(page.getByRole("radio", { name: "Rough" })).toBeChecked();
  await redraw(page, () => page.getByRole("radio", { name: "Sketch" }).click());
  await redraw(page, () => editor(page).fill("set style rough\nlane\n a 裏"));
  await expect(page.getByRole("radio", { name: "Sketch" })).toBeChecked();
});

test("an example replaces the text, which can be brought back", async ({ page, browserName }) => {
  await page.goto("");
  await drawn(page);
  const own = "title 自分の図\nlane\n a 表";
  await redraw(page, () => editor(page).fill(own));
  await redraw(page, () => button(page, "Cloud network").click());
  await expect(editor(page)).toHaveValue(example("cloud"));
  await expect(button(page, "Cloud network")).toHaveAttribute("aria-current", "true");
  await redraw(page, () => button(page, "Back to my text").click());
  await expect(editor(page)).toHaveValue(own);
  await expect(button(page, "Back to my text")).toBeHidden();
  await redraw(page, () => button(page, "Sign-in sequence").click());
  await expect(editor(page)).toHaveValue(example("signin"));
  // WebKit without a window runs separate edits together into one step of undo, on any page.
  if (browserName === "webkit") return;
  await redraw(page, () => editor(page).press("ControlOrMeta+z"));
  await expect(editor(page)).toHaveValue(own);
});

test("a text that takes too long is given up, and the page stays usable meanwhile", async ({ page }) => {
  test.slow();
  await page.goto("");
  await drawn(page);
  const [from, to] = ["a", "b"].map((lane) => Array.from({ length: 700 }, (_, i) => `${lane}${i}`));
  const nodes = (ids: string[]) => ids.map((id) => ` ${id} 表`).join("\n");
  await editor(page).fill(`lane\n${nodes(from)}\nlane\n${nodes(to)}\nedge ${from.join(" ")} -> ${to.join(" ")}`);
  await expect(page.getByText("Still drawing.")).toBeVisible();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator(".paper")).toHaveCSS("background-color", "rgb(20, 20, 20)");
  await expect(page.getByText("Download SVG")).not.toHaveAttribute("href");
  await expect(page.getByText("Drawing took too long and was stopped.")).toBeVisible();
  await editor(page).fill("title 短い図\nlane\n a 表");
  await expect(figure(page)).toHaveAttribute("alt", "短い図", { timeout: 40_000 });
  await drawn(page);
});

test("a text over the limit is not drawn", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await editor(page).fill(`lane\n a ${"図".repeat(20_000)}`);
  await expect(page.getByText("Texts of up to 20,000 characters can be drawn.")).toBeVisible();
  await button(page, "Copy link").click();
  await expect(page.getByText("A link holds up to 20,000 characters.")).toBeVisible();
});

test.describe("when the letter shapes cannot be loaded", () => {
  test.use({ allowed: /font|load|fail/i });
  test("says so, and tries again at the next edit or on request", async ({ page, context }) => {
    await context.route("**/fonts/*", (route) => route.abort());
    await page.goto("");
    await expect(page.getByText("The hand-drawn letters did not load.")).toBeVisible();
    await context.unroute("**/fonts/*");
    await button(page, "Try again").click();
    await drawn(page);
    await context.route("**/*.common.gz", (route) => route.abort());
    await editor(page).fill("lane\n a 表");
    await expect(page.getByText("The hand-drawn letters did not load.")).toBeVisible();
    await context.unroute("**/*.common.gz");
    await redraw(page, () => editor(page).fill("lane\n a 裏"));
  });
});

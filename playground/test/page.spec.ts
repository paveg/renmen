import type { Page } from "@playwright/test";
import { button, drawn, editor, expect, figure, redraw, SITE, test } from "./fixtures.ts";

/** Playwright's own screenshot of the page adds a style, which the CSP refuses in WebKit. */
const behind = (page: Page) =>
  figure(page).evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = new OffscreenCanvas(9, 9).getContext("2d")!;
    canvas.drawImage(image, 0, 0);
    if (canvas.getImageData(4, 4, 1, 1).data[3] > 0) throw new Error("the figure covers the paper");
    return getComputedStyle(image.parentElement!).backgroundColor;
  });

test("every control can be reached and used from the keyboard", async ({ page, browserName }) => {
  await page.goto("");
  await drawn(page);
  // Safari on a Mac stops at links and buttons only with Option held.
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const focused = () => page.evaluate(() => document.activeElement!.id || document.activeElement!.getAttribute("name") || document.activeElement!.textContent!.trim());
  const reach = async (name: string) => {
    for (let i = 0; i < 20 && (await focused()) !== name; i++) await page.keyboard.press(tab);
    expect(await focused()).toBe(name);
    const { outlineStyle } = await page.evaluate(() => {
      const focus = document.activeElement!;
      return getComputedStyle(focus.id === "source" ? focus.closest(".editor")! : focus.matches("input") ? focus.nextElementSibling! : focus);
    });
    expect(outlineStyle, `focus shows on ${name}`).not.toBe("none");
  };
  await reach("Syntax");
  await reach("GitHub");
  await reach("language");
  await reach("source");
  await redraw(page, async () => {
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("title 鍵盤の図\nlane\n a 表\nedge a -> b");
    const mistake = page.getByRole("button", { name: /^line 4/ });
    await expect(mistake).toBeVisible();
    await page.keyboard.press(tab);
    await expect(mistake).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeFocused();
    for (const _ of "\nedge a -> b") await page.keyboard.press("Backspace");
  });
  await reach("role");
  await redraw(page, () => page.keyboard.press("ArrowRight"));
  await expect(editor(page)).toHaveValue(/ a 表 @main/);
  await reach("figure");
  await reach("style");
  await redraw(page, () => page.keyboard.press("ArrowRight"));
  await expect(page.getByRole("radio", { name: "Rough" })).toBeChecked();
  await reach("mode");
  await redraw(page, () => page.keyboard.press("ArrowRight"));
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await reach("share");
  await reach("download");
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  expect(download.suggestedFilename()).toBe("renmen.svg");
  for (const name of ["Image upload", "Copy", "README", "Font and library licenses"]) await reach(name);
  await button(page, "Copy link").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.url()).toContain("#style=rough&text=");
});

test("follows the viewer's light or dark, until one is picked", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("");
  await drawn(page);
  const [body, paper] = [page.locator("body"), page.locator(".paper")];
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(body).toHaveCSS("background-color", "rgb(20, 20, 20)");
  expect(await behind(page)).toBe("rgb(20, 20, 20)");
  await redraw(page, () => page.getByRole("radio", { name: "Light" }).click());
  await expect(paper).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator("#desk")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(body).toHaveCSS("background-color", "rgb(20, 20, 20)");
  expect(await behind(page)).toBe("rgb(255, 255, 255)");
});

test("fits a phone: only the figure scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("");
  await drawn(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBe(0);
  await redraw(page, () => button(page, "Cloud network").click());
  expect(await overflow()).toBe(0);
  const region = page.getByRole("group", { name: "Diagram", exact: true });
  expect(await region.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
  await button(page, "Full size").click();
  await expect(region).toHaveAttribute("data-more", /right/);
  expect(await region.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBeGreaterThan(0);
  await editor(page).fill(`lane\n a A @${"long".repeat(30)}`);
  await expect(page.getByRole("button", { name: /^line 2/ })).toBeVisible();
  expect(await overflow()).toBe(0);
});

test("reads without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(SITE);
  await expect(page.getByRole("heading", { name: "renmen draws it" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Uploads never wait for conversion" })).toBeVisible();
  await expect(page.getByText("edge app -> api").first()).toBeVisible();
  await expect(page.locator("noscript")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeHidden();
  await expect(page.getByText("/plugin install renmen@renmen")).toBeVisible();
  await page.close();
});

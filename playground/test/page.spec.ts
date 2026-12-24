import type { Page } from "@playwright/test";
import { drawn, editor, expect, figure, redraw, SITE, test } from "./fixtures.ts";

/** Playwright's own screenshot of the page adds a style, which the CSP refuses in WebKit. */
const behind = (page: Page) =>
  figure(page).evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = new OffscreenCanvas(9, 9).getContext("2d")!;
    canvas.drawImage(image, 0, 0);
    return [...canvas.getImageData(4, 4, 1, 1).data];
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
    const { outlineStyle } = await page.evaluate(() => getComputedStyle(document.activeElement!));
    expect(outlineStyle, `focus shows on ${name}`).not.toBe("none");
  };
  await reach("GitHub");
  await reach("構文（英語）");
  await reach("examples");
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
    for (const _ of "edge a -> b") await page.keyboard.press("Backspace");
  });
  await reach("style");
  await redraw(page, () => page.keyboard.press("ArrowRight"));
  await expect(page.getByRole("radio", { name: "rough" })).toBeChecked();
  await reach("mode");
  await redraw(page, () => page.keyboard.press("ArrowRight"));
  await expect(page.getByRole("radio", { name: "ダーク" })).toBeChecked();
  await reach("figure");
  await reach("download");
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  expect(download.suggestedFilename()).toBe("renmen.svg");
  await reach("share");
  await page.keyboard.press("Enter");
  await expect.poll(() => page.url()).toContain("#style=rough&text=");
  await reach("使い方");
  await reach("フォントとライブラリのライセンス");
});

test("follows the viewer's light or dark, until one is picked", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("");
  await drawn(page);
  const body = page.locator("body");
  await expect(page.getByRole("radio", { name: "ダーク" })).toBeChecked();
  await expect(body).toHaveCSS("background-color", "rgb(20, 20, 20)");
  expect(await behind(page)).toEqual([20, 20, 20, 255]);
  await redraw(page, () => page.getByRole("radio", { name: "ライト" }).click());
  await expect(body).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await behind(page)).toEqual([255, 255, 255, 255]);
});

test("fits a phone: only the figure scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("");
  await drawn(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBe(0);
  await redraw(page, () => page.getByRole("combobox", { name: "例" }).selectOption("cloud"));
  expect(await overflow()).toBe(0);
  const region = page.getByRole("group", { name: "図", exact: true });
  expect(await region.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBeGreaterThan(0);
  await editor(page).fill(`lane\n a A @${"long".repeat(30)}`);
  await expect(page.getByRole("button", { name: /^line 2/ })).toBeVisible();
  expect(await overflow()).toBe(0);
});

test("reads without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(SITE);
  await expect(page.getByRole("heading", { name: "renmen" })).toBeVisible();
  await expect(page.getByRole("img", { name: "変換が遅れても、アップロードは待たせない" })).toBeVisible();
  await expect(page.locator("noscript")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeHidden();
  await expect(page.getByText("/plugin install renmen@renmen")).toBeVisible();
  await page.close();
});

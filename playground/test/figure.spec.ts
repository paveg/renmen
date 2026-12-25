import { readdirSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { renderSvg } from "../../src/index.ts";
import { downloaded, drawn, editor, example, expect, figure, redraw, test } from "./fixtures.ts";

const NAMES = readdirSync(new URL("../../examples", import.meta.url)).map((file) => file.replace(".renmen", ""));
const FONT = /(?<=data:font\/woff2;base64,)[^)]+/g;

const unpacked = (svg: string) =>
  svg.replace(FONT, (data) => {
    const file = Buffer.from(data, "base64");
    let at = 48;
    for (let table = 0; table < file.readUInt16BE(12); table++) {
      at++;
      while (file[at++] & 0x80);
    }
    const tables = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
    expect(file.readUInt32BE(8)).toBe(file.length);
    return [file.subarray(0, 8), file.subarray(12, 20), file.subarray(24, at), tables].map((part) => part.toString("base64")).join(" ");
  });

test("draws what the CLI draws", async ({ page, browserName }) => {
  test.slow();
  await page.goto("");
  await drawn(page);
  const names = browserName === "chromium" ? NAMES : ["upload.ja", "signin.ja", "cloud"];
  for (const style of ["rough", "sketch"] as const) {
    await redraw(page, () => page.locator(`input[name=style][value=${style}]`).click());
    for (const name of names) {
      await redraw(page, () => editor(page).fill(example(name)));
      const [mine, { svg }] = [await downloaded(page), await renderSvg(example(name), { style, background: true })];
      expect(mine.match(FONT)!.length).toBeGreaterThan(0);
      expect(unpacked(mine) === unpacked(svg), `${name} ${style}`).toBe(true);
    }
  }
});

test("a downloaded SVG draws alone in someone else's page", async ({ page, context }) => {
  await page.goto("");
  await drawn(page);
  const blog = await context.newPage();
  const shot = async (svg: string) => {
    await blog.route("http://blog.test/**", (route) =>
      route.fulfill(route.request().url().endsWith(".svg") ? { contentType: "image/svg+xml", body: svg } : { contentType: "text/html", body: '<!doctype html><body style="margin:0"><img src="a.svg">' }),
    );
    await blog.goto("http://blog.test/");
    await blog.locator("img").evaluate((image: HTMLImageElement) => image.decode());
    return blog.locator("img").screenshot();
  };
  for (const name of ["upload.ja", "cloud"]) {
    await redraw(page, () => editor(page).fill(example(name)));
    const mine = await downloaded(page);
    const seen = await shot(mine);
    expect(seen.equals(await shot((await renderSvg(example(name), { background: true })).svg)), `${name} as the CLI's`).toBe(true);
    expect(seen.equals(await shot(mine.replace(/@font-face\{.*?\)\}/g, ""))), `${name} in its own fonts`).toBe(false);
    expect(seen.equals(await shot(mine.replace(/<(text|path)\b/g, '<$1 display="none"'))), `${name} not blank`).toBe(false);
  }
});

test("draws with the device's letters until the hand-drawn ones are here", async ({ page, context }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/*.common.gz", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("ja/");
  await expect(page.getByText("描く準備をしています")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(figure(page)).toHaveAttribute("src", "../first.ja.svg");
  const before = await size(page);
  expect(before.width / before.height).toBeCloseTo(740 / 268, 1);
  await editor(page).fill(example("upload.ja").replace("アプリ", "画面"));
  await expect(page.getByText("端末のフォントで表示しています")).toBeVisible();
  await expect(figure(page)).toHaveAttribute("src", /^blob:/);
  await expect(page.getByText("SVG をダウンロード")).not.toHaveAttribute("href");
  const draft = await size(page);
  release();
  await drawn(page);
  await expect(page.getByRole("progressbar")).toBeHidden();
  expect(await size(page)).toEqual(draft);
  expect((await downloaded(page)).match(FONT)!.length).toBeGreaterThan(1);
});

const size = (page: Page) =>
  figure(page).evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return { width: image.width, height: image.height };
  });

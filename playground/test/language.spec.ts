import { readFileSync } from "node:fs";
import { parse, ParseError } from "../../src/index.ts";
import { COPY } from "../copy.ts";
import { button, drawn, editor, example, expect, figure, linkTo, redraw, SITE, test } from "./fixtures.ts";

const PAGES = [
  { path: "", lang: "en", title: "Uploads never wait for conversion", text: "upload" },
  { path: "ja/", lang: "ja", title: "変換が遅れても、アップロードは待たせない", text: "upload.ja" },
];
for (const { path, lang, title, text } of PAGES) {
  test(`/${path} is written in ${lang}, whatever the browser prefers`, async ({ browser }) => {
    const page = await browser.newPage({ locale: lang === "en" ? "ja-JP" : "en-US" });
    await page.goto(SITE + path);
    await drawn(page);
    expect(page.url()).toBe(SITE + path);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page).toHaveTitle(COPY[lang as "en"].page.title);
    await expect(editor(page)).toHaveValue(example(text));
    await expect(figure(page)).toHaveAttribute("alt", title);
    const links = await page.locator("link[hreflang]").evaluateAll((all) => all.map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")].join(" ")));
    expect(links).toEqual(["en https://paveg.github.io/renmen/", "ja https://paveg.github.io/renmen/ja/", "x-default https://paveg.github.io/renmen/"]);
    const picture = (await page.locator("meta[property='og:image']").getAttribute("content"))!.replace("https://paveg.github.io/renmen/", SITE);
    const card = Buffer.from(await (await page.request.get(picture)).body());
    expect([card.readUInt32BE(16), card.readUInt32BE(20)]).toEqual([1200, 630]);
    await page.close();
  });
}

test("the switch keeps the text, the style and the mode, both ways", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  const text = "title Mine & 私の図\nlane\n a B";
  await redraw(page, () => editor(page).fill(text));
  await redraw(page, () => page.getByRole("radio", { name: "Rough" }).click());
  await redraw(page, () => page.getByRole("radio", { name: "Dark" }).click());
  for (const [to, path] of [["日本語", "ja/"], ["English", ""]]) {
    await page.getByRole("link", { name: to }).click();
    await expect.poll(() => page.url().split("#")[0]).toBe(SITE + path);
    await drawn(page);
    await expect(editor(page)).toHaveValue(text);
    await expect(page.getByRole("radio", { name: "Rough" })).toBeChecked();
    await expect(page.getByRole("radio", { name: /^(Dark|ダーク)$/ })).toBeChecked();
  }
});

test("the switch turns an example into the same one in the other language", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  await redraw(page, () => button(page, "Checkout").click());
  await page.getByRole("link", { name: "日本語" }).click();
  await drawn(page);
  await expect(editor(page)).toHaveValue(example("checkout.ja"));
});

test("a link shared before there were two languages still opens", async ({ page }) => {
  await page.goto(linkTo("title 前の図\nlane\n a 表", "rough"));
  await drawn(page);
  await expect(figure(page)).toHaveAttribute("alt", "前の図");
});

test("the Japanese page says what a mistake means, over the CLI's own words", async ({ page }) => {
  await page.goto("ja/");
  await drawn(page);
  await editor(page).fill("lane\n a 表\nedge a -> b");
  const mistake = button(page, /line 3: no node b; define it in a lane above/);
  await expect(mistake).toHaveText(/^3行目：ID が b の箱はありません。/);
  await mistake.click();
  await expect(editor(page)).toBeFocused();
});

test("every message of the parser has a meaning in Japanese", () => {
  const source = readFileSync(new URL("../../src/parse.ts", import.meta.url), "utf8");
  const literals = [...source.matchAll(/(?:fail\(|empty\([^"]*|message: )(["'`])(.*?)\1[),} ]/g)].map(([, , text]) => text);
  expect(literals.length).toBeGreaterThan(28);
  for (const text of literals) {
    const kinds = text.includes("${to}") ? ["flow diagram, not a sequence", "sequence diagram, not a flow"].map((kinds) => text.replace(/\$\{to\} diagram, not a \$\{kind\}/, kinds)) : [text];
    for (const kind of kinds) expect(COPY.ja.explain(kind.replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "x")), kind).toMatch(/[ぁ-ん]/);
  }
  try {
    parse("lane\n a");
  } catch (error) {
    expect(COPY.ja.explain((error as ParseError).problems[0].message)).toBe("ID の a に続けて、名前を書きます。");
  }
});

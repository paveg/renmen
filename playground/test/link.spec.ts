import type { Page } from "@playwright/test";
import { button, downloaded, drawn, editor, example, expect, figure, linkTo, redraw, SITE, test } from "./fixtures.ts";

test("a shared link brings back the text and the style", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("");
  await drawn(page);
  const text = 'title 共有「図」 & <b>\nlane\n a 表 | `A→B`\n';
  await redraw(page, () => editor(page).fill(text));
  const share = button(page, "Copy link");
  await share.click();
  await expect.poll(() => page.url()).toBe(linkTo(text));
  if (browserName === "chromium") await expect(button(page, "Copied")).toBeVisible();
  if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(linkTo(text));
  await redraw(page, () => page.getByRole("radio", { name: "Rough" }).click());
  await expect(share).toBeVisible();
  await share.click();
  await expect.poll(() => page.url()).toBe(linkTo(text, "rough"));

  const other = await context.newPage();
  await other.goto(page.url());
  await drawn(other);
  await expect(editor(other)).toHaveValue(text);
  await expect(other.getByRole("radio", { name: "Rough" })).toBeChecked();
  await expect(figure(other)).toHaveAttribute("alt", "共有「図」 & <b>");
});

test("when the clipboard refuses, the address holds the link", async ({ page }) => {
  await page.addInitScript(() => (navigator.clipboard.writeText = () => Promise.reject(new Error("no"))));
  await page.goto("");
  await button(page, "Copy link").click();
  await expect(page.getByText("The link is in the address bar.")).toBeVisible();
  expect(page.url()).toBe(linkTo(example("upload")));
});

test("a link does not pass the example off as its figure", async ({ page, context }) => {
  await context.route("**/fonts/*", () => {});
  await page.goto(linkTo("title 別の図\nlane\n a 表"));
  await expect(editor(page)).toHaveValue(/別の図/);
  await expect(figure(page)).toBeHidden();
  await expect(page.getByText("Download SVG")).not.toHaveAttribute("href");
});

test("opening a link draws its text once", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    let drawings = 0;
    Worker.prototype.postMessage = function (message) {
      document.documentElement.dataset.drawings = String(++drawings);
      post.call(this, message);
    };
  });
  await page.goto(linkTo("title Another\nlane\n a B"));
  await drawn(page);
  await page.clock.runFor(1_000);
  await expect(page.locator("html")).toHaveAttribute("data-drawings", "1");
});

test("a link opened in the page can be undone", async ({ page, browserName }) => {
  await page.goto("");
  await drawn(page);
  await redraw(page, () => editor(page).fill("title 自分の図\nlane\n a 表"));
  await page.evaluate((url) => location.assign(url), linkTo("title 届いた図\nlane\n a 表", "rough"));
  await expect(figure(page)).toHaveAttribute("alt", "届いた図");
  await expect(page.getByRole("radio", { name: "Rough" })).toBeChecked();
  // WebKit without a window runs separate edits together into one step of undo, on any page.
  if (browserName === "webkit") return;
  await editor(page).press("ControlOrMeta+z");
  await expect(editor(page)).toHaveValue(/自分の図/);
});

const skeleton = (page: Page) => page.evaluate(() => [...document.querySelectorAll("*:not(#warnings *, #ink *, #zoom)")].map(({ tagName, attributes }) => `${tagName} ${[...attributes].map(({ name }) => name).sort().join(" ")}`));
const inInk = (page: Page) => page.evaluate(() => [...new Set([...document.querySelectorAll("#ink *")].map(({ tagName, attributes }) => [tagName, ...[...attributes].map(({ name }) => name)].join(" ")))].sort());

const HOSTILE = [
  "<script>window.pwned=1</script>",
  "</style><img src=x onerror=window.pwned=1>",
  "]]></svg><svg onload=window.pwned=1>",
  '"><a href="javascript:window.pwned=1">a</a>',
  "javascript:window.pwned=1",
  "--><foreignObject><iframe src=//evil.test></iframe></foreignObject>",
  "&lt;script&gt;window.pwned=1&#x3c;/script>",
  "{{constructor.constructor('window.pwned=1')()}}",
];

test("markup in a shared text stays text", async ({ page }) => {
  await page.goto(linkTo("title a\nlead b\nlane c\n a d | e || f\n b g\nedge a -> b : h\nlegend i"));
  await drawn(page);
  const clean = await skeleton(page);
  for (const [i, text] of HOSTILE.entries()) {
    await page.goto("about:blank");
    await page.goto(linkTo(`title ${text}\nlead ${text}\nlane ${text}\n a ${text} | ${text} || ${text}\n b ${text}\nedge a -> b : ${text}\nlegend ${text}`));
    await drawn(page);
    await expect(figure(page)).toHaveAttribute("alt", text);
    expect(await skeleton(page), HOSTILE[i]).toEqual(clean);
    expect(await inInk(page), HOSTILE[i]).toEqual(["DIV class", "SPAN class"]);
    const parsed = await page.evaluate((svg) => {
      const { documentElement: root } = new DOMParser().parseFromString(svg, "image/svg+xml");
      const all = [root, ...root.querySelectorAll("*")];
      return { tags: [...new Set(all.map(({ localName }) => localName))], attributes: [...new Set(all.flatMap(({ attributes }) => [...attributes].map(({ name }) => name)))], title: root.querySelector("title")?.textContent };
    }, await downloaded(page));
    expect(parsed.title).toBe(text);
    expect(["svg", "title", "desc", "style", "rect", "path", "text"]).toEqual(expect.arrayContaining(parsed.tags));
    expect(parsed.attributes.filter((name) => /^on|href|^src/.test(name))).toEqual([]);
  }
  expect(await page.evaluate(() => "pwned" in window)).toBe(false);
});

test("markup in a mistake stays text", async ({ page }) => {
  await page.goto("");
  await drawn(page);
  const active = page.locator("script, iframe, img, [onerror], [onload]");
  const clean = await active.count();
  await page.goto("about:blank");
  await page.goto(linkTo(HOSTILE.join("\n")));
  await expect(page.getByRole("button", { name: /^line \d/ })).toHaveCount(HOSTILE.length);
  await expect(page.getByRole("button", { name: /<script>window.pwned=1/ }).first()).toBeVisible();
  await expect(page.getByText("Fix the marked lines to see the diagram.")).toBeVisible();
  await expect(active).toHaveCount(clean);
  expect(await inInk(page)).toEqual(["DIV class", "SPAN class"]);
  expect(await page.evaluate(() => "pwned" in window)).toBe(false);
});

const good = Buffer.from(example("cloud")).toString("base64url");
for (const [what, hash] of Object.entries({
  "broken base64": "text=%%%",
  "a cut-off letter": "text=A",
  "bytes that are not UTF-8": linkTo(new Uint8Array([0x61, 0xff, 0xfe])).split("#")[1],
  "an unknown style": `style=neon&text=${good}`,
  "a style from the prototype": `style=constructor&text=${good}`,
  "a text over the limit": linkTo("あ".repeat(20_001)).split("#")[1],
  "a very long text": `text=${"A".repeat(1_000_000)}`,
})) {
  test(`a link with ${what} is refused, and the example is drawn`, async ({ page }) => {
    await page.goto(`${SITE}#${hash}`);
    await expect(page.getByRole("alert")).toHaveText(/^The text in this link could not be read\./);
    await drawn(page);
    await expect(editor(page)).toHaveValue(example("upload"));
    await expect(figure(page)).toHaveAttribute("alt", "Uploads never wait for conversion");
  });
}

test("fetches only the faces in use, and tells nobody the text", async ({ page, requests }) => {
  const faces = () => requests.flatMap((url) => /fonts\/(\w+)/.exec(url)?.[1] ?? []).sort();
  const english = "title Secret plan\nlane\n a Private node";
  await page.goto(linkTo(english));
  await drawn(page);
  expect(faces()).toEqual(["ShantellSans", "ShantellSans"]);
  await redraw(page, () => editor(page).fill("title 秘密の計画\nlane\n a 表 | `code`"));
  expect(faces()).toEqual(["KiwiMaru", "KiwiMaru", "MPLUS1Code", "ShantellSans", "ShantellSans"]);
  await redraw(page, () => editor(page).fill("title 秘密の齟齬\nlane\n a 表 | `code`"));
  expect(faces()).toEqual(["KiwiMaru", "KiwiMaru", "KiwiMaru", "MPLUS1Code", "ShantellSans", "ShantellSans"]);
  const sent = requests.map((url) => decodeURIComponent(url.split("#")[0])).join("\n");
  expect(sent).not.toMatch(/secret|private|秘密/i);
  expect(sent).not.toContain("?");
  expect(sent).not.toContain(Buffer.from(english).toString("base64url").slice(0, 12));
});

import { readFileSync } from "node:fs";
import { test as base, expect, type Page } from "@playwright/test";

export { expect };
export const SITE = "http://127.0.0.1:4173/renmen/";
export const example = (name: string) => readFileSync(new URL(`../../examples/${name}.renmen`, import.meta.url), "utf8");
export const linkTo = (text: string | Uint8Array, style = "") => `${SITE}#${style && `style=${style}&`}text=${Buffer.from(text).toString("base64url")}`;

export const test = base.extend<{ allowed: RegExp; requests: string[]; page: Page }>({
  allowed: [/^$/, { option: true }],
  requests: async ({}, use) => use([]),
  page: async ({ page, allowed, requests }, use) => {
    const trouble: string[] = [];
    page.on("console", (message) => message.type() === "error" && trouble.push(message.text()));
    page.on("pageerror", (error) => trouble.push(error.message));
    page.on("dialog", (dialog) => {
      trouble.push(`dialog ${dialog.message()}`);
      return dialog.dismiss();
    });
    page.on("request", (request) => {
      requests.push(request.url());
      if (!request.url().startsWith(SITE) && !request.url().startsWith("blob:")) trouble.push(request.url());
    });
    await page.addInitScript(() => addEventListener("securitypolicyviolation", ({ violatedDirective, blockedURI }) => console.error(`CSP ${violatedDirective} ${blockedURI}`)));
    await use(page);
    expect(trouble.filter((line) => !allowed.test(line))).toEqual([]);
  },
});

export const editor = (page: Page) => page.getByRole("textbox", { name: /^(Text|テキスト)$/ });
export const figure = (page: Page) => page.locator("#image");
export const drawn = (page: Page) => expect(page.getByText(/^(The diagram matches the text\.|テキストの内容が図に反映されています。)$/)).toBeVisible();
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

export async function redraw(page: Page, act: () => Promise<unknown>): Promise<void> {
  const link = page.locator("#download");
  const before = (await link.getAttribute("href")) ?? "";
  await act();
  await expect(link).not.toHaveAttribute("href", before);
  await drawn(page);
}

export async function downloaded(page: Page): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /^(Download SVG|SVG をダウンロード)$/ }).click()]);
  expect(download.suggestedFilename()).toBe("renmen.svg");
  return readFileSync(await download.path(), "utf8");
}

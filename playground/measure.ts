import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

// The browser's own throttling leaves out what a worker fetches.

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".gz": "application/gzip", ".png": "image/png" };
const RUNS = 3;
const CHUNK = 4096;

let [mbps, latency, sent, lineFreeAt] = [0, 0, 0, 0];
const server = createServer(async (request, response) => {
  const path = `${import.meta.dirname}/dist${request.url!.replace(/\/$/, "/index.html")}`;
  const type = TYPES[extname(path)];
  const compressed = type !== TYPES[".gz"] && type !== TYPES[".png"];
  const body = compressed ? gzipSync(readFileSync(path)) : readFileSync(path);
  await sleep(latency);
  response.writeHead(200, { "content-type": type, "content-length": body.length, ...(compressed && { "content-encoding": "gzip" }) });
  for (let at = 0; at < body.length; at += CHUNK) {
    const chunk = body.subarray(at, at + CHUNK);
    lineFreeAt = Math.max(lineFreeAt, performance.now()) + (chunk.length * 8) / (mbps * 1000);
    await sleep(lineFreeAt - performance.now());
    response.write(chunk);
    sent += chunk.length;
  }
  response.end();
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}/renmen/`;
const browser = await chromium.launch();

type Marks = Record<"first" | "live" | "input" | "draft" | "edited", number>;
for (const path of ["", "ja/"]) for ([mbps, latency] of [[1.6, 150], [10, 40]]) {
  const runs: Record<string, number>[] = [];
  for (let run = 0; run < RUNS; run++) {
    sent = 0;
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const marks: Partial<Marks> = {};
      Object.assign(window, { marks });
      const mark = (name: keyof Marks) => (marks[name] ??= performance.now());
      document.addEventListener("load", ({ target }) => target instanceof HTMLImageElement && target.id === "image" && !target.src.startsWith("blob:") && mark("first"), true);
      document.addEventListener("input", () => mark("input"), true);
      new MutationObserver(() => {
        const state = document.getElementById("desk")?.dataset.state;
        if (state === "draft" && marks.input) mark("draft");
        if (state === "current") mark(marks.input ? "edited" : "live");
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-state"] });
    });
    const marks = async (last: keyof Marks) =>
      (await page.waitForFunction((name) => { const { marks } = window as unknown as { marks: Marks }; return name in marks && marks; }, last, { timeout: 120_000 })).jsonValue() as Promise<Marks>;
    const edit = async () => {
      const editor = page.locator("#source");
      await editor.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(6, 6));
      await editor.pressSequentially(path ? "図" : "A");
    };
    await page.goto(site + path);
    const { first, live } = await marks("live");
    const transfer = sent / 1000;
    const paint = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0].startTime);
    await edit();
    const { input, edited } = await marks("edited");
    await page.reload();
    await marks("first");
    await edit();
    const early = await marks("edited");
    runs.push({
      "transfer, KB": transfer, "first paint, ms": paint, "first image, ms": first, "first live figure, ms": live, "edit to new figure, ms": edited - input,
      "early edit to a figure, ms": (early.draft ?? early.edited) - early.input, "early edit to its final letters, ms": early.edited - early.input,
    });
    await page.close();
  }
  console.log(`/${path} at ${mbps} Mbps, ${latency} ms`);
  for (const name of Object.keys(runs[0])) {
    const sorted = runs.map((run) => Math.round(run[name])).sort((a, b) => a - b);
    console.log(`  ${name}: median ${sorted[RUNS >> 1]}, range ${sorted[0]} to ${sorted[RUNS - 1]}`);
  }
}
await browser.close();
server.close();

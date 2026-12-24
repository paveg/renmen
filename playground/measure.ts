import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

// The browser's own throttling leaves out what a worker fetches.

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".gz": "application/gzip" };
const RUNS = 5;
const CHUNK = 4096;

let [mbps, latency, sent, lineFreeAt] = [0, 0, 0, 0];
const server = createServer(async (request, response) => {
  const path = `${import.meta.dirname}/dist${request.url!.replace(/\/$/, "/index.html")}`;
  const type = TYPES[extname(path)];
  const compressed = type !== TYPES[".gz"];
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

type Marks = Record<"first" | "live" | "input" | "edited", number>;
for ([mbps, latency] of [[1.6, 150], [10, 40]]) {
  const runs: Record<string, number>[] = [];
  for (let run = 0; run < RUNS; run++) {
    sent = 0;
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const marks: Partial<Marks> = {};
      Object.assign(window, { marks });
      document.addEventListener("load", ({ target }) => target instanceof HTMLImageElement && (marks[!target.src.startsWith("blob:") ? "first" : marks.input ? "edited" : "live"] ??= performance.now()), true);
      document.addEventListener("input", () => (marks.input ??= performance.now()), true);
    });
    const marks = async (last: keyof Marks) =>
      (await page.waitForFunction((name) => { const { marks } = window as unknown as { marks: Marks }; return name in marks && marks; }, last, { timeout: 120_000 })).jsonValue() as Promise<Marks>;
    await page.goto(site);
    await marks("live");
    const transfer = sent / 1000;
    const paint = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0].startTime);
    const editor = page.locator("#source");
    await editor.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(6, 6));
    await editor.pressSequentially("図");
    const { first, live, input, edited } = await marks("edited");
    runs.push({ "transfer, KB": transfer, "first paint, ms": paint, "first image, ms": first, "first live figure, ms": live, "edit to new figure, ms": edited - input });
    await page.close();
  }
  console.log(`${mbps} Mbps, ${latency} ms`);
  for (const name of Object.keys(runs[0])) {
    const sorted = runs.map((run) => Math.round(run[name])).sort((a, b) => a - b);
    console.log(`  ${name}: median ${sorted[RUNS >> 1]}, range ${sorted[0]} to ${sorted[RUNS - 1]}`);
  }
}
await browser.close();
server.close();

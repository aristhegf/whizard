// Makes the parts of the Whizard creatures: node scripts/avatar-art/creatures.mjs [name…] [--look]
// Saves WebP files into apps/web/public/art/creature-parts/. A name is the start of a part's
// folder, such as `hat/crown`. With --look, saves quick, rough ones to the same place.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { CREATURE_PARTS } from "./creatures.js";
import { MOOD_PARTS } from "./moods.js";

const PARTS = [...CREATURE_PARTS, ...MOOD_PARTS];

const HERE = fileURLToPath(new URL(".", import.meta.url));
const OUT = fileURLToPath(new URL("../../apps/web/public/art/creature-parts/", import.meta.url));
const names = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const quality = process.argv.includes("--look") ? { pixels: 384, sharp: 1 } : {};

const server = createServer(async (req, res) => {
  if (req.url === "/") return res.setHeader("Content-Type", "text/html").end("<!doctype html>");
  const body = await readFile(HERE + req.url.slice(1)).catch(() => null);
  if (!body) return res.writeHead(404).end();
  res.setHeader("Content-Type", "text/javascript").end(body);
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
for (const [i, { out }] of PARTS.entries()) {
  if (names.length > 0 && !names.some((n) => out.startsWith(n))) continue;
  await mkdir(OUT + out, { recursive: true });
  const files = await page.evaluate(
    async ({ i, quality }) => {
      const { CREATURE_PARTS, shootPart } = await import("/creatures.js");
      const { MOOD_PARTS } = await import("/moods.js");
      const canvases = shootPart([...CREATURE_PARTS, ...MOOD_PARTS][i], quality);
      return Promise.all(
        Object.entries(canvases).map(async ([name, canvas]) => {
          const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.86 });
          return [name, Array.from(new Uint8Array(await blob.arrayBuffer()))];
        }),
      );
    },
    { i, quality },
  );
  for (const [name, data] of files) {
    await writeFile(`${OUT}${out}/${name}.webp`, Buffer.from(data));
    console.log(`${out}/${name}.webp ${Math.round(data.length / 1024)} KB`);
  }
}
await browser.close();
server.close();

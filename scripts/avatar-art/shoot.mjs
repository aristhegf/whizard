// Makes the avatar's modelled parts: node scripts/avatar-art/shoot.mjs [name…] [--look]
// Saves WebP files into apps/web/public/art/avatar-parts/front/. With --look, saves quick, rough
// ones to the same place.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { ITEMS } from "./items.js";
import { PAINTED } from "./paint.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const OUT = fileURLToPath(
  new URL("../../apps/web/public/art/avatar-parts/front/", import.meta.url),
);
const names = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const sharp = process.argv.includes("--look") ? 1 : 2;

const server = createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  if (path === "/") return res.setHeader("Content-Type", "text/html").end("<!doctype html>");
  const file = path.startsWith("/front/") ? OUT + path.slice(7) : HERE + path.slice(1);
  const body = await readFile(file).catch(() => null);
  if (!body) return res.writeHead(404).end();
  res.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : "image/webp").end(body);
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
for (const [i, item] of ITEMS.entries()) {
  if (names.length > 0 && !names.some((n) => item.out.endsWith(`/${n}`))) continue;
  await mkdir(OUT + item.out, { recursive: true });
  for (const file of item.files) {
    const data = await page.evaluate(
      async ({ i, file, sharp }) => {
        const { shoot } = await import("/studio.js");
        const { ITEMS } = await import("/items.js");
        const item = ITEMS[i];
        const pass = item.passes?.[file] ?? file;
        const canvas = shoot(item.glsl, pass, { above: item.above ?? 0, dark: item.dark, sharp });
        if (file === "shadow") {
          // Shadows stay on the painted head and shoulders.
          const head = await createImageBitmap(
            await (await fetch("/front/face-shape/classic/head-4.webp")).blob(),
          );
          const ctx = canvas.getContext("2d");
          ctx.globalCompositeOperation = "destination-in";
          ctx.drawImage(head, 0, item.above ?? 0);
        }
        const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.88 });
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      },
      { i, file, sharp },
    );
    await writeFile(`${OUT}${item.out}/${file}.webp`, Buffer.from(data));
    console.log(`${item.out}/${file}.webp ${Math.round(data.length / 1024)} KB`);
  }
}
for (const item of PAINTED) {
  if (names.length > 0 && !names.some((n) => item.out.endsWith(`/${n}`))) continue;
  await mkdir(OUT + item.out, { recursive: true });
  const files = await page.evaluate(async (out) => {
    const { PAINTED } = await import("/paint.js");
    const canvases = await PAINTED.find((p) => p.out === out).paint();
    return Promise.all(
      Object.entries(canvases).map(async ([name, canvas]) => {
        const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.88 });
        return [name, Array.from(new Uint8Array(await blob.arrayBuffer()))];
      }),
    );
  }, item.out);
  for (const [name, data] of files) {
    await writeFile(`${OUT}${item.out}/${name}.webp`, Buffer.from(data));
    console.log(`${item.out}/${name}.webp ${Math.round(data.length / 1024)} KB`);
  }
}
await browser.close();
server.close();

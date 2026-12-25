// Draws the ready-made avatars (apps/web/src/avatar/samples.ts) with the site's own drawing code,
// and saves them as the pictures in apps/web/public/art/avatars/.
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const WEB = fileURLToPath(new URL("../../apps/web/", import.meta.url));
const vite = createRequire(`${WEB}package.json`).resolve("vite");
const { createServer } = await import(pathToFileURL(vite).href);

const server = await createServer({
  root: WEB,
  configFile: false,
  // Apart from the dev server's own cache, which may be in use.
  cacheDir: "node_modules/.vite-avatar-art",
  optimizeDeps: { entries: ["src/avatar/samples.ts"] },
  logLevel: "error",
});
await server.listen(0);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${server.resolvedUrls.local[0]}manifest.webmanifest`);
const pictures = await page.evaluate(async () => {
  const { SAMPLES, sampleCode } = await import("/src/avatar/samples.ts");
  const { avatarPicture } = await import("/src/avatar/render.ts");
  return Promise.all(
    Object.keys(SAMPLES).map(async (id) => {
      const image = new Image();
      // Drawn big and made smaller, so the edges are smooth.
      image.src = await avatarPicture(sampleCode(id), 1024);
      await image.decode();
      const canvas = new OffscreenCanvas(384, 384);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, 384, 384);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.86 });
      return [id, Array.from(new Uint8Array(await blob.arrayBuffer()))];
    }),
  );
});
for (const [id, data] of pictures) {
  await writeFile(`${WEB}public/art/avatars/${id}.webp`, Buffer.from(data));
  console.log(`${id}.webp ${Math.round(data.length / 1024)} KB`);
}
await browser.close();
await server.close();

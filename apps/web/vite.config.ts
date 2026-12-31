import { createReadStream, readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { reducedMotionCss } from "./reducedMotionCss";

/**
 * MediaPipe's WebAssembly face detector, for the admin's eyes cropper, served at /mediapipe/:
 * straight from node_modules while developing, and copied into the build. Its files aren't in
 * the package's exports, and bundling the loader breaks it, so they're served as they are.
 */
function mediapipeWasm(): Plugin {
  const dir = new URL("./node_modules/@mediapipe/tasks-vision/wasm/", import.meta.url);
  const files = {
    "vision_wasm_internal.js": "text/javascript",
    "vision_wasm_internal.wasm": "application/wasm",
  } as const;
  type File = keyof typeof files;
  return {
    name: "mediapipe-wasm",
    configureServer(server) {
      server.middlewares.use("/mediapipe/", (req, res, next) => {
        const name = (req.url ?? "").replace(/^\//, "").split("?")[0] as File;
        if (!(name in files)) return next();
        res.setHeader("Content-Type", files[name]);
        createReadStream(fileURLToPath(new URL(name, dir))).pipe(res);
      });
    },
    generateBundle() {
      // Only the browser's build serves them; the Worker's build has no use for them.
      if (this.environment.name !== "client") return;
      for (const name of Object.keys(files) as File[]) {
        this.emitFile({
          type: "asset",
          fileName: `mediapipe/${name}`,
          source: readFileSync(fileURLToPath(new URL(name, dir))),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    mediapipeWasm(),
    cloudflare({ configPath: "../server/wrangler.jsonc" }),
  ],
  css: { postcss: { plugins: [reducedMotionCss()] } },
  server: {
    allowedHosts: true,
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});

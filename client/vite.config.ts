/// <reference types="vitest" />
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * `vite build --mode demo` makes a self-contained preview: the real API and socket modules are swapped
 * for an in-browser fake server with sample data and simulated teammates (src/demo). The normal build never
 * includes that code.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

function demoSwap(): Plugin {
  const swaps: Record<string, string> = {
    [path.resolve(here, "src/lib/api.ts")]: path.resolve(here, "src/demo/api.ts"),
    [path.resolve(here, "src/lib/socket.ts")]: path.resolve(here, "src/demo/socket.ts"),
  };
  return {
    name: "lcb-demo-swap",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || importer.includes(`${path.sep}src${path.sep}demo${path.sep}`)) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      return r && swaps[r.id] ? swaps[r.id] : null;
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === "demo" ? [demoSwap()] : [])],
  base: mode === "demo" ? "./" : "/",
  build: mode === "demo" ? { outDir: "dist-demo" } : undefined,
  define: mode === "demo" ? { "import.meta.env.VITE_DEMO": JSON.stringify("1") } : undefined,
  server: {
    port: 5173,
    // Same-origin in dev: the browser talks to Vite, Vite forwards API + websockets to the server.
    proxy: {
      "/api": "http://localhost:4000",
      "/socket.io": { target: "http://localhost:4000", ws: true },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    css: false,
  },
}));

import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";

// Two builds: the browser's (the default, Netlify's: the stations play in the
// browser, no Pi) into dist-browser/, and the Pi's (--mode pi: the API on the
// page's own server, beo-radio-web) into dist/, which the Pi serves
export default defineConfig(({mode}) => ({
  resolve: {
    alias: {
      "@api": fileURLToPath(new URL(mode === "pi" ? "src/api.ts" : "src/api-browser.ts", import.meta.url)),
    },
  },
  build: {target: "es2022", outDir: mode === "pi" ? "dist" : "dist-browser"},
  server: {
    // pnpm run dev:pi talks to a Pi: PI=192.168.77.35 pnpm run dev:pi
    proxy: process.env.PI ? {"/api": {target: `http://${process.env.PI}`, ws: true}} : undefined,
  },
}));

import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";

// Two builds: the Pi's (the real API on the page's own server) and the demo
// (Netlify: a mock API in the browser; the real one is not in the bundle)
export default defineConfig(({mode}) => ({
  resolve: {
    alias: {
      "@api": fileURLToPath(new URL(mode === "demo" ? "src/api-demo.ts" : "src/api.ts", import.meta.url)),
    },
  },
  build: {target: "es2022"},
  server: {
    // pnpm run dev talks to a Pi: PI=192.168.77.35 pnpm run dev
    proxy: process.env.PI ? {"/api": {target: `http://${process.env.PI}`, ws: true}} : undefined,
  },
}));

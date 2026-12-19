import {defineConfig, lazyPlugins, type Plugin} from "vite-plus";
import {fileURLToPath} from "node:url";
import {svelte} from "@sveltejs/vite-plugin-svelte";
import {svelteTesting} from "@testing-library/svelte/vite";

// Two builds: the browser's (the default, Netlify's: the stations play in the
// browser, no Pi) into dist-browser/, and the Pi's (--mode pi: the API on the
// page's own server, beo-radio-web) into dist/, which the Pi serves
// pnpm run dev: the relay (netlify/functions/identify.mts) on /api/identify,
// as Netlify serves it
const relay: Plugin = {
  name: "identify-relay",
  configureServer(server) {
    server.middlewares.use("/api/identify", async (req, res) => {
      const {default: handler} = await server.ssrLoadModule("/netlify/functions/identify.mts");
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const response: Response = await handler(new Request(new URL(req.originalUrl!, "http://localhost"), {
        method: req.method, headers: req.headers as Record<string, string>,
        body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  },
};

// the site's address for index.html's link previews (%VITE_SITE_URL%): Netlify
// sets URL in its builds; elsewhere none, the image's path alone
process.env.VITE_SITE_URL ??= process.env.URL ?? "";

export default defineConfig(({mode}) => ({
  staged: {"*": "vp check --fix"},
  // vp check: lint and types, not the formatter (Oxfmt would rewrite the code's own layout)
  check: {fmt: false},
  fmt: {ignorePatterns: ["dist/**", "dist-browser/**"]},
  lint: {
    ignorePatterns: ["dist/**", "dist-browser/**"],
    jsPlugins: [{name: "vite-plus", specifier: "vite-plus/oxlint-plugin"}],
    rules: {"vite-plus/prefer-vite-plus-imports": "error"},
    options: {typeAware: true, typeCheck: true},
  },
  // the tests: Svelte's browser build, its components unmounted after each test (svelteTesting)
  plugins: lazyPlugins(() => [svelte(), ...(process.env.VITEST ? [svelteTesting()] : []), ...(mode === "pi" ? [] : [relay])]),
  resolve: {
    alias: {
      "@api": fileURLToPath(new URL(mode === "pi" ? "src/api/pi.ts" : "src/api/browser.ts", import.meta.url)),
    },
  },
  build: {target: "es2022", outDir: mode === "pi" ? "dist" : "dist-browser"},
  server: {
    // pnpm run dev:pi talks to a Pi: PI=192.168.77.35 pnpm run dev:pi
    proxy: process.env.PI ? {"/api": {target: `http://${process.env.PI}`, ws: true}} : undefined,
  },
}));

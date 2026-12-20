import {defineConfig, lazyPlugins, type Plugin} from "vite-plus";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import preact from "@preact/preset-vite";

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
      const response: Response = await handler(
        new Request(new URL(req.originalUrl!, "http://localhost"), {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
        }),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  },
};

// the browser build: the stations served as /stations.json too, for the Pi
// (beo-sat-radio's stations_url fetches them from the site)
const stationsFile: Plugin = {
  name: "stations-file",
  generateBundle() {
    this.emitFile({type: "asset", fileName: "stations.json", source: readFileSync("src/api/stations.json")});
  },
};

// the site's address for index.html's link previews (%VITE_SITE_URL%): Netlify
// sets URL in its builds; elsewhere none, the image's path alone
process.env.VITE_SITE_URL ??= process.env.URL ?? "";

export default defineConfig(({mode}) => ({
  staged: {"*": "vp check --fix"},
  // the code's own style: long lines, {a} without spaces, x => without parentheses
  fmt: {
    printWidth: 120,
    bracketSpacing: false,
    arrowParens: "avoid",
    // stations.json: a station a line, as written
    ignorePatterns: ["dist/**", "dist-browser/**", "pnpm-lock.yaml", "src/api/stations.json"],
  },
  lint: {
    ignorePatterns: ["dist/**", "dist-browser/**"],
    jsPlugins: [{name: "vite-plus", specifier: "vite-plus/oxlint-plugin"}],
    rules: {"vite-plus/prefer-vite-plus-imports": "error"},
    options: {typeAware: true, typeCheck: true},
  },
  plugins: lazyPlugins(() => [preact(), ...(mode === "pi" ? [] : [relay, stationsFile])]),
  resolve: {
    alias: {
      "@api": fileURLToPath(new URL(mode === "pi" ? "src/api/pi.ts" : "src/api/browser.ts", import.meta.url)),
    },
  },
  // Lightning CSS: the breakpoints (styles/media.css) as @custom-media
  css: {transformer: "lightningcss", lightningcss: {drafts: {customMedia: true}}},
  build: {target: "es2022", cssMinify: "lightningcss", outDir: mode === "pi" ? "dist" : "dist-browser"},
  server: {
    // pnpm run dev:pi talks to a Pi: PI=192.168.77.35 pnpm run dev:pi
    proxy: process.env.PI ? {"/api": {target: `http://${process.env.PI}`, ws: true}} : undefined,
  },
}));

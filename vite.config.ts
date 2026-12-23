import {defineConfig, lazyPlugins, type Plugin} from "vite-plus";
import {fileURLToPath} from "node:url";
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

// pnpm run dev: Netlify Dev answers nothing at /.netlify/identity itself
// (@netlify/identity calls it at window.location.origin, here localhost: it
// has no setting for another one); netlify.toml cannot redirect it there
// either (Netlify refuses a rule whose path starts with /.netlify). Sent to
// the deployed site instead, the only one that actually has it
const IDENTITY_SITE = "https://ouverture-radio.netlify.app";
const identityRelay: Plugin = {
  name: "identity-relay",
  configureServer(server) {
    server.middlewares.use("/.netlify/identity", async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const sent = new Headers();
      for (const [key, value] of Object.entries(req.headers))
        if (typeof value === "string" && !["host", "connection", "content-length"].includes(key)) sent.set(key, value);
      const response = await fetch(new URL(req.originalUrl!, IDENTITY_SITE), {
        method: req.method,
        headers: sent,
        body: req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined,
      });
      const back = new Headers(response.headers);
      back.delete("content-encoding"); // fetch already decoded the body; its own length, below
      back.delete("content-length");
      res.writeHead(response.status, Object.fromEntries(back));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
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
  plugins: lazyPlugins(() => [preact(), ...(mode === "pi" ? [] : [relay, identityRelay])]),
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

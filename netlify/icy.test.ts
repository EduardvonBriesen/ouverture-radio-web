import {afterEach, expect, test, vi} from "vite-plus/test";
import {clean, streamTitle} from "./icy";

/** A stream of `chunks`, with icy-metaint as given. */
function serve(metaint: number | null, chunks: Uint8Array[]) {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            chunks.forEach(chunk => c.enqueue(chunk));
            c.close();
          },
        }),
        {headers: metaint == null ? {} : {"icy-metaint": String(metaint)}},
      ),
  );
}

/** metaint bytes of audio, then a metadata block of `text`. */
function icy(metaint: number, text: string) {
  const meta = new TextEncoder().encode(text);
  const blocks = Math.ceil(meta.length / 16);
  const out = new Uint8Array(metaint + 1 + blocks * 16);
  out[metaint] = blocks;
  out.set(meta, metaint + 1);
  return out;
}

afterEach(() => vi.unstubAllGlobals());

test("the title after metaint bytes, in pieces", async () => {
  const data = icy(100, "StreamTitle='Bonobo - Kerala';StreamUrl='';");
  serve(100, [data.subarray(0, 50), data.subarray(50, 101), data.subarray(101)]);
  expect(await streamTitle("https://x")).toBe("Bonobo - Kerala");
});

test("an apostrophe inside the title", async () => {
  serve(8, [icy(8, "StreamTitle='Guns N' Roses - Patience';")]);
  expect(await streamTitle("https://x")).toBe("Guns N' Roses - Patience");
});

test("none: no metaint, a stream that ends first, an empty title", async () => {
  serve(null, [new Uint8Array(10)]);
  expect(await streamTitle("https://x")).toBe("");
  serve(100, [new Uint8Array(60)]);
  expect(await streamTitle("https://x")).toBe("");
  serve(4, [icy(4, "StreamTitle=' - ';")]);
  expect(await streamTitle("https://x")).toBe("");
});

test("clean: one line, not too long", () => {
  expect(clean("  A \n -  B ")).toBe("A - B");
  expect(clean("x".repeat(400))).toHaveLength(300);
});

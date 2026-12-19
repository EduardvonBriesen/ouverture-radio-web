// A station's own title (ICY metadata, StreamTitle), read from its stream:
// what a page cannot (no Icy-MetaData header from a page). The relay's
// (functions/identify.mts); kept out of functions/, where every file is one.

const ICY_MS = 5000;                // the station's title, this long at most
const MAX_TEXT = 300;               // as the notes' texts

/** The station's title now (ICY StreamTitle), or "": the first metadata
 * block, after icy-metaint bytes of audio. */
export async function streamTitle(url: string): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ICY_MS);
  try {
    const response = await fetch(url, {headers: {"Icy-MetaData": "1"}, signal: abort.signal});
    const metaint = Number(response.headers.get("icy-metaint"));
    if (!response.ok || !response.body || !(metaint > 0)) return "";
    const reader = response.body.getReader();
    let data = new Uint8Array(0);
    // the audio, the length byte (x16 bytes), the block
    while (data.length <= metaint || data.length < metaint + 1 + data[metaint] * 16) {
      const {done, value} = await reader.read();
      if (done) return "";
      data = concat(data, value);
    }
    const block = new TextDecoder().decode(data.subarray(metaint + 1, metaint + 1 + data[metaint] * 16));
    return clean(/StreamTitle='(.*?)';/s.exec(block)?.[1] ?? "");
  } catch {
    return "";                      // down, too slow, no metadata: no title
  } finally {
    clearTimeout(timer);
    abort.abort();                  // a live stream: stop reading it
  }
}

const concat = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

/** One line, not too long; a station's " - " (no title) is none. */
export const clean = (text: string) => {
  const line = text.split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_TEXT);
  return /^[-\s]*$/.test(line) ? "" : line;
};

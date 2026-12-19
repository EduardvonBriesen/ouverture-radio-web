// The browser build's relay to Shazam (Netlify Function, POST /api/identify):
// Shazam takes no request from a page, so the page sends a clip of the
// station's stream here, decoded by the browser, and this asks Shazam with
// shazam-api (an unofficial client, as the Pi's beo-identify: it can stop
// working whenever Shazam changes something; GPL, so it runs here, never in
// the page). It also reads the station's own title (ICY metadata, which a
// page cannot), the program when the song is not found.
//
//   POST /api/identify?preset=N   body: the clip, 16 kHz mono s16le PCM (or
//                                 none: the station's title only)
//   200 {"title": "Artist - Title" | null, "heard": "the station's title" | ""}

import {Shazam, s16LEToSamplesArray} from "shazam-api";
import STATIONS from "../../src/stations.json" with {type: "json"};

const MAX_CLIP = 16000 * 2 * 15;    // bytes: 15 s, at most
const ICY_MS = 5000;                // the station's title, this long at most
const MAX_TEXT = 300;               // as the notes' texts

const stations = STATIONS as {preset: number; url: string; titles?: boolean}[];

export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return new Response("POST only", {status: 405});
  const preset = Number(new URL(req.url).searchParams.get("preset"));
  // only the stations' streams: this is no proxy to any url
  const station = stations.find(s => s.preset === preset);
  if (!station) return new Response("no such station", {status: 400});
  if (Number(req.headers.get("content-length") ?? 0) > MAX_CLIP) return new Response("clip too long", {status: 413});
  const clip = new Uint8Array(await req.arrayBuffer());
  if (clip.length > MAX_CLIP) return new Response("clip too long", {status: 413});

  const [title, heard] = await Promise.all([
    recognize(clip),
    station.titles === false ? "" : streamTitle(station.url),
  ]);
  return Response.json({title, heard}, {headers: {"Cache-Control": "no-store"}});
};

// a listener asks twice a minute (the title) and a clip now and then: 30 a
// minute an address leaves room for a few tabs, not for a script (429 past it)
export const config = {
  path: "/api/identify",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

/** "Artist - Title" from Shazam, or null (nothing found, no clip, Shazam failed). */
async function recognize(clip: Uint8Array): Promise<string | null> {
  if (clip.length < 16000 * 2 * 3) return null;     // under 3 s: not worth asking
  try {
    const song = await new Shazam().recognizeSong(s16LEToSamplesArray(clip.subarray(0, clip.length & ~1)));
    if (!song?.title) return null;
    return clean(song.artist ? `${song.artist} - ${song.title}` : song.title) || null;
  } catch (error) {
    console.error("shazam:", error);
    return null;
  }
}

/** The station's title now (ICY StreamTitle), or "": the first metadata
 * block, after icy-metaint bytes of audio. */
async function streamTitle(url: string): Promise<string> {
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
const clean = (text: string) => {
  const line = text.split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_TEXT);
  return /^[-\s]*$/.test(line) ? "" : line;
};

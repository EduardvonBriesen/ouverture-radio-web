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
import STATIONS from "../../src/api/stations.json" with {type: "json"};
import {clean, streamTitle} from "../icy";

const MAX_CLIP = 16000 * 2 * 15;    // bytes: 15 s, at most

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

// a listener asks once a minute (the title) and a clip now and then: 30 a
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

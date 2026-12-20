// Where a listener listens, for the others' maps (src/lib/listeners.ts): a
// device says what it plays and under which handle (a setting: anyone's, the
// same as another's if they like; "": unseen, as stopped) on a change, every
// HERE_BEAT_MS while it plays, and "" when it stops. This puts it in the
// snapshot (Netlify Blobs, "here") and tells the devices on the listeners
// channel (Ably, published with the key: no device publishes there itself).
// Signed in or not: a guest's browser is as anyone's.
//
//   POST /api/here body: {"device": "b-4f2a9c", "station": "FIP" | "", "handle": "ana" | ""}
//        200 {"who": the listener, as the entries know them (the page leaves itself out)}
//   GET  /api/here 200 [Here], heard from lately: a device just come
//   400: no device, no such station, not a handle

import {createHash} from "node:crypto";
import {getStore} from "@netlify/blobs";
import {getUser} from "@netlify/identity";
import STATIONS from "../../src/api/stations.json" with {type: "json"};
import {HERE_GONE_MS, LISTENERS, asHandle, handleError, placed, type Here} from "../../src/lib/listeners";
import {DEVICE} from "../live";

const ABLY = "https://main.realtime.ably.net";
const NAMES = new Set((STATIONS as {name: string}[]).map(s => s.name));
const NOW = "now"; // the snapshot's key

/** Opaque: no one learns an account's id, nor a device's. */
const hash = (text: string) => createHash("sha256").update(text).digest("base64url").slice(0, 16);

export default async (req: Request): Promise<Response> => {
  const store = getStore({name: "here", consistency: "strong"});
  if (req.method === "GET") {
    const all: Here[] = (await store.get(NOW, {type: "json"})) ?? [];
    const now = Date.now();
    return Response.json(
      all.filter(e => now - e.at <= HERE_GONE_MS),
      {headers: {"Cache-Control": "no-store"}},
    );
  }
  if (req.method !== "POST") return new Response("GET or POST", {status: 405});

  let body: {device?: unknown; station?: unknown; handle?: unknown};
  try {
    body = (await req.json()) ?? {};
  } catch {
    return new Response("not JSON", {status: 400});
  }
  const {device, station} = body;
  if (typeof device !== "string" || !DEVICE.test(device)) return new Response("no device", {status: 400});
  if (typeof station !== "string" || (station && !NAMES.has(station)))
    return new Response("no such station", {status: 400});
  const handle = typeof body.handle === "string" ? asHandle(body.handle) : "";
  if (handle && handleError(handle)) return new Response(handleError(handle), {status: 400});

  // the listener: the account's, signed in (one through all its devices); else the browser's
  const user = await getUser();
  const who = hash(user ? `user:${user.id}` : `device:${device}`);
  const entry: Here = {id: hash(`${who}:${device}`), who, handle, station: handle ? station : "", at: Date.now()};
  const told = () => Response.json({who}, {headers: {"Cache-Control": "no-store"}});

  // read, change, write only if no other device wrote meanwhile: else again
  for (let tries = 0; tries < 5; tries++) {
    const kept = await store.getWithMetadata(NOW, {type: "json"});
    const all: Here[] = kept?.data ?? [];
    if (!entry.station && !all.some(e => e.id === entry.id)) return told(); // not shown: nothing to say
    const {modified} = await store.setJSON(
      NOW,
      placed(all, entry, entry.at),
      kept ? {onlyIfMatch: kept.etag} : {onlyIfNew: true},
    );
    if (modified) {
      await publish(entry);
      return told();
    }
  }
  return new Response("busy, again later", {status: 409});
};

async function publish(entry: Here) {
  const key = process.env.ABLY_API_KEY;
  if (!key?.includes(":")) return console.warn("here: no ABLY_API_KEY");
  const response = await fetch(`${ABLY}/channels/${LISTENERS}/messages`, {
    method: "POST",
    headers: {"Content-Type": "application/json", Authorization: `Basic ${btoa(key)}`},
    body: JSON.stringify({name: "here", data: {type: "here", ...entry}}),
  });
  if (!response.ok) console.warn("here: ably", response.status, await response.text());
}

// a device says so on a change and every five minutes: 30 a minute an address
export const config = {
  path: "/api/here",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

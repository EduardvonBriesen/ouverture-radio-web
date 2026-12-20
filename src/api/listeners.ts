// The others listening (the browser build, signed in: lib/listeners.ts): who
// plays which station, from the snapshot when this page joins and then the
// listeners channel (live.ts hands its messages here); and this browser's own
// station, said to the function (netlify/functions/here.mts) when it changes
// and every HERE_BEAT_MS while it plays. The user's handle and whether it is
// shown (netlify/functions/handle.mts), for the config.

import {store} from "../lib/store";
import {HERE_BEAT_MS, HERE_GONE_MS, placed, shown, type Here} from "../lib/listeners";

export const listeners = store({here: [] as Here[], handle: "", hidden: false, on: false});

/** The others to show (not this user), MAX_SHOWN at most. */
export const others = () => shown(listeners.here, listeners.handle);

let device = "",
  station = "", // this browser's, said last
  beat = 0,
  prune = 0;

/** Signed in (live.ts): the user's handle, the others listening, this browser's station from now. */
export async function startListeners(id: string) {
  if (listeners.on) return;
  listeners.on = true;
  device = id;
  addEventListener("pagehide", leave);
  addEventListener("pageshow", back);
  beat = window.setInterval(() => station && say(station), HERE_BEAT_MS);
  // the stale gone from the map, though no message says so
  prune = window.setInterval(
    () => (listeners.here = listeners.here.filter(e => Date.now() - e.at <= HERE_GONE_MS)),
    60000,
  );
  const [profile, here] = await Promise.all([get("api/handle"), get("api/here")]);
  if (profile) Object.assign(listeners, {handle: profile.handle, hidden: profile.hidden});
  if (Array.isArray(here)) listeners.here = here.filter(valid);
  if (station) say(station);
}

/** Signed out: off the others' maps, theirs forgotten. */
export function stopListeners() {
  if (!listeners.on) return;
  leave();
  removeEventListener("pagehide", leave);
  removeEventListener("pageshow", back);
  clearInterval(beat);
  clearInterval(prune);
  Object.assign(listeners, {here: [], handle: "", hidden: false, on: false});
}

/** This browser plays `name` ("": nothing): said, if it changed. */
export function playing(name: string) {
  if (name === station) return;
  station = name;
  if (listeners.on) say(name);
}

/** A message from the listeners channel. */
export function receiveHere(m: unknown) {
  if (valid(m)) listeners.here = placed(listeners.here, m);
}

/** The handle or its showing changed; what is wrong ("" if nothing). */
export async function changeProfile(change: {handle?: string; hidden?: boolean}): Promise<string> {
  try {
    const response = await fetch("api/handle", {method: "PUT", body: JSON.stringify(change)});
    if (response.status === 409) return "taken";
    if (!response.ok) return (await response.text()) || `HTTP ${response.status}`;
    const profile: {handle: string; hidden: boolean} = await response.json();
    Object.assign(listeners, profile);
    if (station) say(station); // under the new handle, or off the maps
    return "";
  } catch {
    return "no connection";
  }
}

/** A handle no one has yet (JOIN asks before the account is made). */
export async function handleFree(handle: string): Promise<boolean> {
  const got = await get(`api/handle?name=${encodeURIComponent(handle)}`);
  return got?.free === true;
}

const valid = (m: unknown): m is Here => {
  const e = m as Here;
  return (
    !!e &&
    typeof e.id === "string" &&
    typeof e.handle === "string" &&
    typeof e.station === "string" &&
    Number.isFinite(e.at)
  );
};

async function get(url: string) {
  try {
    const response = await fetch(url, {cache: "no-store"});
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function say(name: string) {
  void fetch("api/here", {method: "POST", body: JSON.stringify({device, station: name})}).catch(() => {});
}

// leaving: off the maps now, not in six minutes (a beacon: it goes as the page closes)
function leave() {
  if (station) navigator.sendBeacon("api/here", JSON.stringify({device, station: ""}));
}

// back from the browser's back-forward cache: on the maps again
function back(event: PageTransitionEvent) {
  if (event.persisted && station) say(station);
}

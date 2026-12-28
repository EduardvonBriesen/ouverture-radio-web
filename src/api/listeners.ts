// The others listening (the browser build, signed in, or signed out with a
// handle: lib/listeners.ts): who plays which station, from the snapshot when
// this page joins and then the listeners channel (live.ts hands its messages
// here); and this browser's own station, said to the function
// (netlify/functions/here.mts) under its handle when either changes and
// every HERE_BEAT_MS while it plays. The handle and offline are settings
// (browser.ts tells them here: setHandle; no handle, or offline: unseen),
// kept in this browser, and signed in, the user's on every device (account.ts).

import {store} from "../lib/store";
import {HERE_BEAT_MS, HERE_GONE_MS, placed, shown, type Here} from "../lib/listeners";

export const listeners = store({
  here: [] as Here[],
  handle: "",
  offline: false,
  on: false,
  self: "", // this listener, as the entries know them (here.mts says so)
});

/** The others to show (not this listener), MAX_SHOWN at most. */
export const others = () => shown(listeners.here, listeners.self);

let device = "",
  station = "", // this browser's, said last
  beat = 0,
  prune = 0;

/** On the listeners' channel (live.ts): the others listening, this browser's station from now. */
export async function startListeners(id: string) {
  if (listeners.on) return;
  listeners.on = true;
  device = id;
  addEventListener("pagehide", leave);
  addEventListener("pageshow", back);
  document.addEventListener("visibilitychange", visible);
  beat = window.setInterval(() => station && say(station), HERE_BEAT_MS);
  // the stale gone from the map between syncs, though no message says so;
  // a missed message (one came while this page's stream was away) no
  // reason to miss another for good, so the snapshot fetched again here too
  prune = window.setInterval(() => {
    listeners.here = listeners.here.filter(e => Date.now() - e.at <= HERE_GONE_MS);
    visible(); // hidden: when it is shown again
  }, 60000);
  await syncListeners();
  if (station) say(station);
}

/** The snapshot fetched again, this browser's channel reconnected or not:
 * a "here" message missed while away is caught up on here instead. */
export async function syncListeners() {
  try {
    const response = await fetch("api/here", {cache: "no-store"});
    const here: unknown = response.ok ? await response.json() : null;
    if (Array.isArray(here)) listeners.here = here.filter(valid);
  } catch {
    // the channel's messages still come
  }
}

// back from another tab, the screen locked or the laptop's lid, however long: the snapshot fetched again at once
function visible() {
  if (!document.hidden) void syncListeners();
}

/** Off it: off the others' maps, theirs forgotten. */
export function stopListeners() {
  if (!listeners.on) return;
  leave();
  removeEventListener("pagehide", leave);
  removeEventListener("pageshow", back);
  document.removeEventListener("visibilitychange", visible);
  clearInterval(beat);
  clearInterval(prune);
  Object.assign(listeners, {here: [], on: false, self: ""});
}

/** This browser plays `name` ("": nothing): said, if it changed. */
export function playing(name: string) {
  if (name === station) return;
  station = name;
  if (listeners.on) say(name);
}

/** The handle and offline (settings; no handle, or offline: unseen): said, if they changed. */
export function setHandle(handle = "", offline = false) {
  if (handle === listeners.handle && offline === listeners.offline) return;
  Object.assign(listeners, {handle, offline});
  if (listeners.on && station) say(station); // under the new handle, or off the maps
}

/** A message from the listeners channel. */
export function receiveHere(m: unknown) {
  if (valid(m)) listeners.here = placed(listeners.here, m);
}

const valid = (m: unknown): m is Here => {
  const e = m as Here;
  return (
    !!e &&
    typeof e.id === "string" &&
    typeof e.who === "string" &&
    typeof e.handle === "string" &&
    typeof e.station === "string" &&
    Number.isFinite(e.at)
  );
};

/** What this device says: its station, under the handle (none, or offline: unseen). */
const saying = (name: string) =>
  JSON.stringify({device, station: name, handle: listeners.offline ? "" : listeners.handle});

function say(name: string) {
  void fetch("api/here", {method: "POST", body: saying(name)})
    .then(response => (response.ok ? response.json() : null))
    .then(got => {
      if (typeof got?.who === "string") listeners.self = got.who;
    })
    .catch(() => {});
}

// leaving: off the maps now, not in six minutes (a beacon: it goes as the page closes)
function leave() {
  if (station) navigator.sendBeacon("api/here", saying(""));
}

// back from the browser's back-forward cache: on the maps again
function back(event: PageTransitionEvent) {
  if (event.persisted && station) say(station);
}

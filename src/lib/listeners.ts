// Who listens where (the browser build, signed in): a user's handle, and the
// station each of their devices plays, shared by the functions
// (netlify/functions/handle.mts, here.mts) and the page (api/listeners.ts).
// A device says so when it changes and every HERE_BEAT_MS while it plays; one
// silent HERE_GONE_MS is gone.

export const HANDLE = /^[a-z0-9_]{2,20}$/;
const RESERVED = new Set(["admin", "ed", "ouverture", "radio", "root", "staff", "support", "system"]);
export const HERE_BEAT_MS = 5 * 60000;
export const HERE_GONE_MS = 6 * 60000;
export const MAX_SHOWN = 10; // other listeners shown, at most
export const LISTENERS = "listeners"; // the Ably channel: every signed-in device subscribes, only the function publishes

/** One device of a listener's, playing `station` (by name). `id`: the user's
 * device, opaque (not the user's id): the same through a change of handle. */
export interface Here {
  id: string;
  handle: string;
  station: string;
  at: number; // ms
}

/** A handle as typed, made one: lower case, no @ before it. */
export const asHandle = (typed: string) => typed.trim().replace(/^@/, "").toLowerCase();

/** What is wrong with a handle, or "". */
export function handleError(handle: string) {
  if (!HANDLE.test(handle)) return "2 to 20 of a-z, 0-9 and _";
  if (RESERVED.has(handle)) return "not that one";
  return "";
}

/** The listeners to show: heard from lately, not `self`, each handle once
 * (its device heard last), newest first, MAX_SHOWN at most. */
export function shown(entries: Here[], self: string, now = Date.now()): Here[] {
  const byHandle = new Map<string, Here>();
  for (const e of entries)
    if (e.handle !== self && now - e.at <= HERE_GONE_MS && (byHandle.get(e.handle)?.at ?? -1) < e.at)
      byHandle.set(e.handle, e);
  return [...byHandle.values()].sort((a, b) => b.at - a.at).slice(0, MAX_SHOWN);
}

/** `entries` with `next` in its device's place (station "": that device gone),
 * the stale ones dropped. */
export function placed(entries: Here[], next: Here, now = Date.now()): Here[] {
  const kept = entries.filter(e => e.id !== next.id && now - e.at <= HERE_GONE_MS);
  return next.station ? [...kept, next] : kept;
}

// Who listens where (the browser build): a listener's handle (a setting:
// anyone's, the same as another's if they like), and the station each of
// their devices plays, shared by the function (netlify/functions/here.mts)
// and the page (api/listeners.ts).
// A device says so when it changes and every HERE_BEAT_MS while it plays; one
// silent HERE_GONE_MS is gone.

const RESERVED = new Set(["admin", "ed", "ouverture", "radio", "root", "staff", "support", "system"]);
export const HERE_BEAT_MS = 5 * 60000;
export const HERE_GONE_MS = 6 * 60000;
export const MAX_SHOWN = 10; // other listeners shown, at most
export const LISTENERS = "listeners"; // the Ably channel: every signed-in device subscribes, only the function publishes

/** One device of a listener's, playing `station` (by name). `who`: the
 * listener, opaque (an account's, or a browser's signed out: never the
 * account's id); `id`: the device, the same. */
export interface Here {
  id: string;
  who: string;
  handle: string;
  station: string;
  at: number; // ms
}

/** A handle as typed, made one: no @ before it, its capitals kept. */
export const asHandle = (typed: string) => typed.trim().replace(/^@/, "");

export const RESERVED_HANDLE = "that name is taken";

/** What is wrong with a handle, or "": a sentence's end ("Hi there a, sorry
 * but that name is too short."). */
export function handleError(handle: string) {
  if (!/^\w*$/.test(handle)) return "a name can only have letters, digits and _"; // \w: A-Z, a-z, 0-9, _ (no u flag)
  if (handle.length < 2) return "that name is too short";
  if (handle.length > 20) return "that name is too long";
  if (RESERVED.has(handle.toLowerCase())) return RESERVED_HANDLE;
  return "";
}

/** The listeners to show: heard from lately, not `self` (a `who`), each
 * listener once (their device heard last), newest first, MAX_SHOWN at most. */
export function shown(entries: Here[], self: string, now = Date.now()): Here[] {
  const byWho = new Map<string, Here>();
  for (const e of entries)
    if (e.who !== self && now - e.at <= HERE_GONE_MS && (byWho.get(e.who)?.at ?? -1) < e.at) byWho.set(e.who, e);
  return [...byWho.values()].sort((a, b) => b.at - a.at).slice(0, MAX_SHOWN);
}

/** `entries` with `next` in its device's place (station "": that device gone),
 * the stale ones dropped. */
export function placed(entries: Here[], next: Here, now = Date.now()): Here[] {
  const kept = entries.filter(e => e.id !== next.id && now - e.at <= HERE_GONE_MS);
  return next.station ? [...kept, next] : kept;
}

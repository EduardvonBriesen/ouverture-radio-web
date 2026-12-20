// What a device sends (netlify/functions/account.mts), checked: what the page
// sends, but it comes from anyone.

import type {Changes} from "../src/lib/sync";
import {asHandle, handleError} from "../src/lib/listeners";
import {SERVICES, type Note, type Service, type Settings} from "../src/types";

export const MAX_BODY = 4 << 20; // bytes
export const MAX_NOTES = 10000; // a list, the removed ids as many
export const MAX_FAVORITES = 1000;
const MAX_PLAYED = 366 * 24 * 3600 * 1000; // ms a station, sent at once (a device offline long)
const MAX_TEXT = 300; // a field's characters, as the page's
const TEXTS = ["time", "title", "station", "note", "heard", "show", "identified"] as const;

/** The body as Changes, its notes only the fields a note has, the settings only
 * those there are; null when it is none. */
export function parse(text: string): Changes | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const {
    notes,
    removed,
    favorites = {},
    settings = {},
    played = {},
  } = (body ?? {}) as Partial<Record<keyof Changes, unknown>>;
  if (!Array.isArray(notes) || !Array.isArray(removed)) return null;
  if (notes.length > MAX_NOTES || removed.length > MAX_NOTES) return null;
  if (!removed.every(id => typeof id === "string" && id.length <= 40)) return null;
  const clean: Note[] = [];
  for (const n of notes as Record<string, unknown>[]) {
    if (typeof n?.id !== "string" || n.id.length > 40 || typeof n.time !== "string") return null;
    const note = {id: n.id, title: "", station: ""} as Note;
    for (const key of TEXTS) if (typeof n[key] === "string") note[key] = n[key].slice(0, MAX_TEXT);
    if (n.status === "identifying" || n.status === "unknown") note.status = n.status;
    clean.push(note);
  }
  if (typeof favorites !== "object" || !favorites || Array.isArray(favorites)) return null;
  const starred = Object.entries(favorites);
  if (starred.length > MAX_FAVORITES || !starred.every(([n, on]) => n.length <= MAX_TEXT && typeof on === "boolean"))
    return null;
  if (typeof played !== "object" || !played || Array.isArray(played)) return null;
  const heard = Object.entries(played);
  if (
    heard.length > MAX_FAVORITES ||
    !heard.every(([n, ms]) => n.length <= MAX_TEXT && Number.isFinite(ms) && ms >= 0 && ms <= MAX_PLAYED)
  )
    return null;
  const {service, handle, offline} = (settings ?? {}) as Record<string, unknown>;
  if (service !== undefined && !SERVICES.includes(service as Service)) return null;
  // a handle: one ("" none), as the page makes it
  if (handle !== undefined && (typeof handle !== "string" || (handle && handleError(asHandle(handle))))) return null;
  if (offline !== undefined && typeof offline !== "boolean") return null;
  const chosen: Settings = {
    ...(service !== undefined && {service: service as Service}),
    ...(handle !== undefined && {handle: asHandle(handle as string)}),
    ...(offline !== undefined && {offline: offline as boolean}),
  };
  return {
    notes: clean,
    removed: removed as string[],
    favorites: favorites as Record<string, boolean>,
    settings: chosen,
    played: played as Record<string, number>,
  };
}

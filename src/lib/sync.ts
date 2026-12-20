// What is kept for a signed-in user (the browser build: netlify/functions/account.mts),
// shared by the function and the page: the notes and the ids removed (so a removal on
// one device is not brought back by another that still has the note), the favorite
// stations by name, the settings, the play time by station. A device sends only what changed there.

import type {Note, Settings} from "../types";

export interface Book {
  notes: Note[];
  removed: string[];
  favorites: string[];
  settings: Settings;
  played: Record<string, number>; // ms by station name, every device's
}

/** What a device sends: the notes changed there, the ids removed, the stations
 * made favorites (true) or no longer (false), the settings changed. */
export interface Changes {
  notes: Note[];
  removed: string[];
  favorites: Record<string, boolean>;
  settings: Settings;
  played: Record<string, number>; // ms heard there since it last sent
}

export const EMPTY: Book = {notes: [], removed: [], favorites: [], settings: {}, played: {}};

/** The play times `base` with those `added`. */
export function addedUp(base: Record<string, number>, added: Record<string, number>) {
  const sum = {...base};
  for (const [name, ms] of Object.entries(added)) sum[name] = (sum[name] ?? 0) + ms;
  return sum;
}

/** The favorites `base` with the `changes` made to them. */
export function starred(base: Iterable<string>, changes: Record<string, boolean>): string[] {
  const names = new Set(base);
  for (const [name, on] of Object.entries(changes)) {
    if (on) names.add(name);
    else names.delete(name);
  }
  return [...names];
}

/** `base` with `changed` over it (a note in both: the one changed), less the ids
 * `removed`, newest first. */
export function combine(base: Note[], changed: Note[], removed: Iterable<string>): Note[] {
  const gone = new Set(removed);
  const byId = new Map(base.map(n => [n.id, n]));
  for (const n of changed) byId.set(n.id, n);
  return [...byId.values()].filter(n => !gone.has(n.id)).sort((a, b) => b.time.localeCompare(a.time));
}

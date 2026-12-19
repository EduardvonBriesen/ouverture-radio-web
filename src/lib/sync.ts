// The notes kept for a signed-in user (the browser build: netlify/functions/notes.mts),
// shared by the function and the page: the notes and the ids removed, so a removal on one
// device is not brought back by another that still has the note.

import type {Note} from "../types";

export interface Book {
  notes: Note[];
  removed: string[];
}

/** `base` with `changed` over it (a note in both: the one changed), less the ids
 * `removed`, newest first. */
export function combine(base: Note[], changed: Note[], removed: Iterable<string>): Note[] {
  const gone = new Set(removed);
  const byId = new Map(base.map(n => [n.id, n]));
  for (const n of changed) byId.set(n.id, n);
  return [...byId.values()].filter(n => !gone.has(n.id)).sort((a, b) => b.time.localeCompare(a.time));
}

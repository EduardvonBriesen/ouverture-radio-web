// The notes a device sends (netlify/functions/notes.mts), checked: what the
// page sends, but it comes from anyone.

import type {Book} from "../src/lib/sync";
import type {Note} from "../src/types";

export const MAX_BODY = 4 << 20; // bytes
export const MAX_NOTES = 10000; // a list, the removed ids as many
const MAX_TEXT = 300; // a field's characters, as the page's
const TEXTS = ["time", "title", "station", "note", "heard", "show", "identified"] as const;

/** The body as a Book, its notes only the fields a note has; null when it is none. */
export function parse(text: string): Book | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const {notes, removed} = (body ?? {}) as Partial<Record<keyof Book, unknown>>;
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
  return {notes: clean, removed: removed as string[]};
}

// The page's text rules, without the page: a station's title with or
// without its name, a title that names a song, the note of the song playing.
// Shared by the radio's state, the notes and api/browser.ts; tested in text.test.ts.

import type {Note, Song} from "../types";

export const pad = (n: number) => String(n).padStart(2, "0");

/** Text folded for a search or a match: no case, no accents. */
export function fold(text: string | undefined) {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The station's title (the show, the song) with its name: as it is when
 * it names the station; else after it, "FIP - Club Jazzafip", the title's
 * own symbol the separator when it starts with one ("FIP: news"), named
 * in it or not. */
export function withStation(show: string, name: string) {
  show = show.trim();
  if (/^[\p{P}\p{S}]/u.test(show)) return `${name} ${show}`; // the name always before a separator
  // the name as words of its own ("Jazzafip" is not FIP)
  if (new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(fold(name))}($|[^\\p{L}\\p{N}])`, "u").test(fold(show)))
    return show;
  return `${name} - ${show}`;
}

/** The station's title on the display, under its name: without the name
 * or the separators it starts with ("NTS 1 - Deep Medi": "Deep Medi"). */
export function withoutStation(show: string, name: string) {
  const lead = new RegExp(`^(?:[\\p{P}\\p{S}\\s]+|${escapeRegExp(name)}(?![\\p{L}\\p{N}]))+`, "iu");
  return show.replace(lead, "").trim();
}

/** A station's title that names a song ("Artist - Title"), not a show: as
 * looks_like_song in beo-radio-web. */
export const looksLikeSong = (title: string | undefined) => /\S \s*[-\u2013\u2014] \s*\S/.test(title || "");

/** The note of the song playing, or undefined, as find_noted in
 * beo-radio-web: a song's title, a note heard with it or found as it; a
 * show's title or none, only the note being identified there (the next
 * song in the show is a song of its own). */
export const findNoted = (notes: Note[], song: Song) =>
  notes.find(n => {
    if (n.station !== song.station) return false;
    const heard = n.heard ?? n.title ?? "";
    if (!looksLikeSong(song.title)) return n.status === "identifying" && heard === song.title;
    return [heard, n.title, n.identified].includes(song.title);
  });

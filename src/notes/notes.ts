// The songs noted: fetched when the state's "notes" changes, added and
// removed by the NOTE key, edited in the notes' view (NoteList.tsx), a song
// opened in a streaming service.

import {changeNotes, changeSettings, fetchNotes, fetchSettings} from "@api";
import {flashText, showMessage} from "../radio/radio";
import {loadSettings} from "../lib/settings";
import {store} from "../lib/store";
import {findNoted, fold, looksLikeSong, pad, withoutStation} from "../lib/text";
import type {Note, Service, Song} from "../types";

const FOUND_MS = 8000; // a song identified: its title on the display
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// a note's text, or its title (the browser build): beo-radio-web edits only the note
export const EDIT_TITLES = import.meta.env.MODE !== "pi";
// signing in, for the notes on every device (the browser build: on the Pi they are already)
export const ACCOUNTS = import.meta.env.MODE !== "pi";

export const notes = store({
  list: [] as Note[], // the songs noted, newest first (/api/notes)
  // the streaming service the songs open in: the one first chosen, a setting
  // (@api's, fetched with the notes: signed in, it can change on another
  // device); until then, both. The browser's own at first, before a paint.
  service: loadSettings().service ?? null,
  search: "",
});

let notesRev: string | null = null; // the state's "notes" when they were fetched
const removing = new Set<string>(); // ids removed here, the Pi not done yet

/** The note of the song playing, or undefined. */
export const notedNote = (song: Song) => findNoted(notes.list, song);

/** The state's "notes" revision: fetched again when it changed. */
export function notesChanged(rev: string | null) {
  if (rev !== notesRev) void loadNotes(rev);
}

/** Note the song playing (its title, station and time), or, noted
 * already, no longer. */
export async function toggleNote(song: Song | null) {
  if (!song) return showMessage("nothing playing to note");
  const noted = notedNote(song);
  flashText(noted ? "NOTE REMOVED" : looksLikeSong(song.title) ? "NOTED" : "IDENTIFYING...");
  if (noted) void removeNote(noted.id);
  else setNotes(await changeNotes({add: song}));
}

async function loadNotes(rev: string | null) {
  notesRev = rev;
  try {
    const [list, settings] = await Promise.all([fetchNotes(), fetchSettings()]);
    setNotes(list);
    notes.service = settings.service ?? null;
  } catch {
    notesRev = null; // again with the next state
  }
}

/** The notes from the Pi (null: the change failed). */
function setNotes(list: Note[] | null) {
  if (!list) return showMessage("notes not saved");
  // a song identified since, Shazam's title not the station's: on the
  // display for a while
  const found = list.find(
    n =>
      !n.status &&
      notes.list.some(o => o.id === n.id && o.status === "identifying") &&
      (n.identified || n.title !== n.heard),
  );
  if (found) flashText(found.identified || found.title, FOUND_MS);
  notes.list = list.filter(n => !removing.has(n.id)); // a list from before a removal
}

// remove: at once on the page, then on the Pi; back if the Pi failed
export async function removeNote(id: string) {
  removing.add(id);
  setNotes(notes.list); // without it (setNotes leaves out removing)
  const list = await changeNotes({remove: id});
  removing.delete(id);
  if (list) setNotes(list);
  else {
    showMessage("not removed");
    void loadNotes(null);
  }
}

/** A note's text or title, as typed: kept, unless it is as it was. */
export function editNote(id: string, key: "title" | "note", typed: string) {
  const note = notes.list.find(n => n.id === id);
  const value = typed.replace(/\s*\n\s*/g, " "); // a note is one line, wrapped (pasted lines joined)
  if (!note || value.trim() === noteText(note, key)) return;
  void changeNotes(key === "title" ? {edit: id, title: value} : {edit: id, note: value}).then(setNotes);
}

// the streaming services a song noted opens in: their names, a song searched
// for (Spotify searches only with a login: its search)
export const STREAMING: Record<Service, {name: string; title: string; search: (term: string) => string}> = {
  apple: {name: "APPLE MUSIC", title: "Apple Music", search: term => `https://music.apple.com/search?term=${term}`},
  spotify: {name: "SPOTIFY", title: "Spotify", search: term => `https://open.spotify.com/search/${term}`},
};

/** The streaming service the songs open in, from now on: the first one chosen. */
export function chooseService(id: Service) {
  if (notes.service) return;
  setTimeout(() => setService(id)); // after the click: the link opens first
}

/** The streaming service the songs open in (the setup's keys). */
export function setService(id: Service) {
  notes.service = id;
  void changeSettings({service: id});
}

// a note's text, never typed: the show (when the station's title was its
// name), as on the display (no station's name before it); emptied, it stays empty
export const noteText = (n: Note, key: "title" | "note") =>
  (key === "title" ? n.title : (n.note ?? (n.show && withoutStation(n.show, n.station)))) || "";

/** "18 dec 15:15", the year too when it is not this one. */
export const noteTime = (iso: string) => dateText(iso, new Date(iso).getFullYear() !== new Date().getFullYear());

/** "18 dec 15:15", "18 dec 2026 15:15" with the year; "" for no date. */
function dateText(iso: string, year: boolean) {
  const t = new Date(iso);
  if (isNaN(t.getTime())) return "";
  return `${t.getDate()} ${MONTHS[t.getMonth()]}${year ? ` ${t.getFullYear()}` : ""} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

// --- the search, in the notes' first line ------------------------------------------
// Words typed, each somewhere in a note: its titles (the station's, Shazam's,
// the show), date ("18 dec", "2026-12-18", "15:15"), station or note. Case
// and accents do not count.

function noteSearchText(n: Note) {
  const date = dateText(n.time, true);
  return fold(
    [n.title, n.heard, n.identified, n.show, n.station, n.note, date, (n.time || "").slice(0, 10)].join("\n"),
  );
}

/** A note the search lets through. */
export function matches(n: Note) {
  const words = fold(notes.search).split(/\s+/).filter(Boolean);
  const text = noteSearchText(n);
  return words.every(w => text.includes(w));
}

/** The song's own page in Apple Music (iTunes Search API, no key), else
 * Apple Music's search for it. The window opened at once: after the
 * lookup it would be a blocked popup. */
export async function openSong(song: string, search: string) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null; // Apple's page gets no hold on this one
  let url = search;
  try {
    const query = new URLSearchParams({term: song.replace(" - ", " "), entity: "song", limit: "1"});
    const response = await fetch(`https://itunes.apple.com/search?${query}`);
    if (response.ok) url = (await response.json()).results?.[0]?.trackViewUrl || search;
  } catch {
    // offline, rate limited: the search
  }
  if (tab) tab.location.href = url;
  else location.href = url;
}

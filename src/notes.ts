// The songs noted, in the globe's place: the list, its search, a note's
// title and text edited, removed, a song opened in a streaming service; and
// the NOTE key's toggle. main.ts gives it the page (installNotes).

import {fetchNotes, changeNotes} from "@api";
import {findNoted, fold, looksLikeSong, pad, withoutStation} from "./text";
import type {Note, Song, Station} from "./types";

const FLASH_MS = 1500;              // NOTED, NOTE REMOVED on the display
const FOUND_MS = 8000;              // a song identified: its title on the display
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// a note's text, or its title (the browser build): beo-radio-web edits only the note
const EDIT_TITLES = import.meta.env.MODE !== "pi";
// the streaming service the songs noted open in: the one first chosen, kept
// in the browser; until then, both
const SERVICE_KEY = "radio-web-service";

/** What the notes need of the page. */
export interface NotesPage {
  stations(): Station[];
  flash(text: string, ms: number): void;
  message(text: string): void;
  press(button: HTMLElement): void;
  choose(preset: number): void;
  render(): void;
}

const $ = (id: string) => document.getElementById(id)!;
let page: NotesPage;
let notes: Note[] = [];             // the songs noted, newest first (/api/notes)
let notesRev: string | null = null; // the state's "notes" when they were fetched
let service = localStorage.getItem(SERVICE_KEY);
const removing = new Set<string>(); // ids removed here, the Pi not done yet

/** The note of the song playing, or undefined. */
export const notedNote = (song: Song) => findNoted(notes, song);

/** The state's "notes" revision: fetched again when it changed. */
export function notesChanged(rev: string | null) {
  if (rev !== notesRev) void loadNotes(rev);
}

/** Note the song playing (its title, station and time), or, noted
 * already, no longer. */
export async function toggleNote(song: Song | null) {
  if (!song) return page.message("nothing playing to note");
  const noted = notedNote(song);
  page.flash(noted ? "NOTE REMOVED" : looksLikeSong(song.title) ? "NOTED" : "IDENTIFYING...", FLASH_MS);
  if (noted) void removeNote(noted.id);
  else setNotes(await changeNotes({add: song}));
}

async function loadNotes(rev: string | null) {
  notesRev = rev;
  try {
    setNotes(await fetchNotes());
  } catch {
    notesRev = null;                // again with the next state
  }
}

/** The notes from the Pi (null: the change failed). */
function setNotes(list: Note[] | null) {
  if (!list) return page.message("notes not saved");
  // a song identified since, Shazam's title not the station's: on the
  // display for a while
  const found = list.find(n => !n.status && notes.some(o => o.id === n.id && o.status === "identifying")
                               && (n.identified || n.title !== n.heard));
  if (found) page.flash(found.identified || found.title, FOUND_MS);
  notes = list.filter(n => !removing.has(n.id));   // a list from before a removal
  renderNotes();
  page.render();
}

function noteTime(iso: string) {
  const t = new Date(iso);
  if (isNaN(t.getTime())) return "";
  const year = t.getFullYear() !== new Date().getFullYear() ? ` ${t.getFullYear()}` : "";
  return `${t.getDate()} ${MONTHS[t.getMonth()]}${year} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

let notesSignature = "";
function renderNotes() {
  const list = $("notes-list");
  // not while a note is typed: the list again when it is left (focusout)
  if (list.contains(document.activeElement) && document.activeElement!.matches("input, textarea")) return;
  const signature = service + JSON.stringify(notes);
  if (signature === notesSignature) return;
  notesSignature = signature;
  const template = $("note-template") as HTMLTemplateElement;
  list.replaceChildren(...notes.map(n => {
    const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    item.dataset.id = n.id;
    item.dataset.search = noteSearchText(n);
    const name = item.querySelector<HTMLInputElement>(".note-name")!;
    name.value = n.title;
    name.placeholder = n.status === "identifying" ? "identifying..." : "not recognised";
    name.readOnly = !EDIT_TITLES || n.status === "identifying";
    // Shazam's title, when it differs from the station's song title
    if (n.identified) {
      const alt = document.createElement("p");
      alt.className = "note-alt";
      alt.textContent = `shazam: ${n.identified}`;
      item.querySelector(".note-meta")!.before(alt);
    }
    // "18 dec 15:15 on FIP": the station plays when clicked, unless it is
    // no longer in the list or was AirPlay
    const meta = item.querySelector(".note-meta")!;
    meta.append(noteTime(n.time));
    if (n.station) {
      const preset = page.stations().find(s => s.name === n.station)?.preset;
      const station = document.createElement(preset != null ? "a" : "span");
      station.className = "note-station";
      station.textContent = n.station;
      if (preset != null && station instanceof HTMLAnchorElement) {
        station.href = "#notes";
        station.dataset.play = String(preset);
        station.title = `Play ${n.station}`;
      }
      meta.append(" on ", station);
    }
    // still identifying
    if (n.status === "identifying" && n.title) meta.append(" / identifying...");
    // the song in the streaming service, to add there (Shazam's title
    // matches best); Spotify searches only with a login: its search
    const song = !n.status && (n.identified || n.title);
    if (song) {
      const term = encodeURIComponent(song.replace(" - ", " "));
      for (const [id, name, href] of [
        ["apple", "apple music", `https://music.apple.com/search?term=${term}`],
        ["spotify", "spotify", `https://open.spotify.com/search/${term}`],
      ]) {
        if (service && service !== id) continue;
        const music = document.createElement("a");
        music.className = "note-station";
        music.target = "_blank";
        music.rel = "noopener";
        music.textContent = name;
        music.href = href;
        music.title = `${song} in ${name === "spotify" ? "Spotify" : "Apple Music"}`;
        music.dataset.service = id;
        if (id === "apple") music.dataset.music = song;
        meta.append(" / ", music);
      }
    }
    const text = item.querySelector<HTMLTextAreaElement>(".note-text")!;
    text.value = noteText(n, "note");
    return item;
  }));
  const empty = document.createElement("li");
  empty.className = "notes-empty";
  empty.textContent = notes.length ? "No note matches." : "Press NOTE while a song plays to keep it here.";
  list.append(empty);
  filterNotes();
  fitNotes();
}

/** The song's own page in Apple Music (iTunes Search API, no key), else
 * Apple Music's search for it. The window opened at once: after the
 * lookup it would be a blocked popup. */
async function openSong(song: string, search: string) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;       // Apple's page gets no hold on this one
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

// --- the search, in the notes' first line ------------------------------------------
// Words typed, each somewhere in a note: its titles (the station's, Shazam's,
// the show), date ("18 dec", "2026-12-18", "15:15"), station or note. Case
// and accents do not count.

function noteSearchText(n: Note) {
  const t = new Date(n.time);
  const date = isNaN(t.getTime()) ? "" : `${t.getDate()} ${MONTHS[t.getMonth()]} ${t.getFullYear()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  return fold([n.title, n.heard, n.identified, n.show, n.station, n.note, date, (n.time || "").slice(0, 10)].join("\n"));
}

/** Show the notes that match the search; a line when none does. */
function filterNotes() {
  const words = fold(($("notes-search") as HTMLInputElement).value).split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const item of $("notes-list").children as HTMLCollectionOf<HTMLElement>) {
    if (item.classList.contains("notes-empty")) continue;
    item.hidden = !words.every(w => item.dataset.search!.includes(w));
    if (!item.hidden) shown++;
  }
  const empty = $("notes-list").querySelector<HTMLElement>(".notes-empty");
  if (empty) empty.hidden = shown > 0;
}

// remove: at once on the page, then on the Pi; back if the Pi failed
async function removeNote(id: string) {
  removing.add(id);
  setNotes(notes);                  // without it (setNotes leaves out removing)
  const list = await changeNotes({remove: id});
  removing.delete(id);
  if (list) setNotes(list);
  else {
    page.message("not removed");
    void loadNotes(null);
  }
}

const fieldOf = (field: HTMLInputElement) => field.classList.contains("note-name") ? "title" : "note";
// a note's text, never typed: the show (when the station's title was its
// name), as on the display (no station's name before it); emptied, it stays empty
const noteText = (n: Note, key: "title" | "note") =>
  (key === "title" ? n.title : n.note ?? (n.show && withoutStation(n.show, n.station))) || "";

/** The notes' fields as high as their text, where the browser does not
 * size them itself (field-sizing); only while shown (no height hidden). */
export function fitNotes(field?: HTMLTextAreaElement) {
  if (CSS.supports("field-sizing", "content")) return;
  for (const t of field ? [field] : $("notes-list").querySelectorAll<HTMLTextAreaElement>("textarea")) {
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }
}

/** The notes' keys and fields. */
export function installNotes(p: NotesPage) {
  page = p;
  const list = $("notes-list");
  const search = $("notes-search") as HTMLInputElement;

  search.addEventListener("input", () => {
    filterNotes();
    list.scrollTop = 0;
  });
  search.addEventListener("keydown", event => {
    if (event.key === "Escape" && search.value) {   // clear, then leave
      search.value = "";
      filterNotes();
      event.preventDefault();
    } else if (event.key === "Enter" || event.key === "Escape") {
      search.blur();
    }
  });

  // the station of a note: plays it; its song: in the streaming service,
  // the first one chosen from now on
  list.addEventListener("click", event => {
    const chosen = (event.target as Element).closest<HTMLElement>("a[data-service]");
    if (chosen && !service) {
      service = chosen.dataset.service!;
      localStorage.setItem(SERVICE_KEY, service);
      setTimeout(renderNotes);      // after the click: the link opens first
    }
    const music = (event.target as Element).closest<HTMLAnchorElement>("a[data-music]");
    if (music) {
      event.preventDefault();
      void openSong(music.dataset.music!, music.href);
      return;
    }
    const link = (event.target as Element).closest<HTMLElement>("a[data-play]");
    if (!link) return;
    event.preventDefault();
    page.choose(Number(link.dataset.play));
    page.render();
  });

  list.addEventListener("click", event => {
    const button = (event.target as Element).closest<HTMLElement>(".note-del");
    const id = button?.closest("li")?.dataset.id;
    if (!button || !id) return;
    page.press(button);
    void removeNote(id);
  });

  // a note's text, or its title (the browser build): kept when left or on Enter
  list.addEventListener("change", event => {
    const field = event.target as HTMLInputElement;
    const id = field.closest("li")?.dataset.id;
    const note = notes.find(n => n.id === id);
    const key = fieldOf(field);
    const value = field.value.replace(/\s*\n\s*/g, " ");   // a note is one line, wrapped (pasted lines joined)
    if (!id || !note || value.trim() === noteText(note, key)) return;
    void changeNotes(key === "title" ? {edit: id, title: value} : {edit: id, note: value}).then(setNotes);
  });
  list.addEventListener("keydown", event => {
    const field = event.target as HTMLInputElement;
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();       // no new line in a note
      if (event.key === "Escape") {
        const note = notes.find(n => n.id === field.closest("li")?.dataset.id);
        field.value = note ? noteText(note, fieldOf(field)) : "";
      }
      field.blur();
    }
  });
  list.addEventListener("focusout", () => setTimeout(renderNotes));
  list.addEventListener("input", event => {
    if (event.target instanceof HTMLTextAreaElement) fitNotes(event.target);
  });
}

// The browser's API: the radio in the browser, no Pi (the default build,
// Netlify's; pnpm run dev). The same functions as api.ts; the
// stations' streams play in an <audio> element, favorites and notes are kept
// in this browser. A browser cannot read a stream's ICY metadata: the
// station's title comes from the relay while it plays. A song noted is identified as on the Pi: a clip of the stream,
// decoded here, to Shazam through the relay (netlify/functions/identify.mts),
// which also reads the station's title, the program when nothing is found.
// Signed in (Netlify Identity, notes/Account.tsx), the notes, favorites and
// settings are also kept for the user (netlify/functions/account.mts) and the
// same on every device.

import type * as Real from "./pi";
import type {CommandResult, Note, NotesChange, Settings, State, Station} from "../types";
import {looksLikeSong} from "../lib/text";
import {combine, starred, type Book, type Changes} from "../lib/sync";
import {loadSettings, saveSettings} from "../lib/settings";
import {getUser, handleAuthCallback, onAuthChange, refreshSession} from "@netlify/identity";
import STATIONS from "./stations.json";

// the volume: 0 (silent) to VOLUME_MAX (full), VOLUME_DB a step, as the ear
// hears it (equal steps of amplitude are lost near the top); the radio's
// -6 dB to start, as volume_db on the Pi
const VOLUME_MAX = 20,
  VOLUME_DB = 2,
  VOLUME_START = 17;
const VOLUME_KEY = "radio-web-volume";
const MAX_TEXT = 300; // a note's characters, at most, as on the Pi
const CLIP_MS = 10000; // the stream read this long for a clip
const CLIP_S = 12; // seconds sent to Shazam, at most
const CLIP_BYTES = 4 << 20; // the stream read this far, at most
const RATE = 16000; // the clip: 16 kHz mono s16le, as Shazam takes it
const TITLE_MS = 60000; // the station's title asked of the relay this often, playing (a call each)
// the demo's names still: favorites and notes kept from before
const FAVORITES_KEY = "radio-web-demo-favorites";
const NOTES_KEY = "radio-web-demo-notes";
// the notes changed and the ids removed here, the stations starred or not and
// the settings changed, not yet sent (signed in)
const CHANGED_KEY = "radio-web-notes-changed";
const REMOVED_KEY = "radio-web-notes-removed";
const STARRED_KEY = "radio-web-favorites-changed";
const SETTINGS_CHANGED_KEY = "radio-web-settings-changed";

const stations = STATIONS as (Station & {url: string; titles?: boolean})[];
const presets = stations.map(s => s.preset);
const byPreset = (preset: number | null) => stations.find(s => s.preset === preset);

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}

let favorites = new Set<string>(load<string[]>(FAVORITES_KEY, []));
let notes = load<Note[]>(NOTES_KEY, []);
// identifying when the page was left: no longer (as forget_identifying on the Pi)
for (const n of notes) {
  if (n.status !== "identifying") continue;
  delete n.status;
  if (!n.title) n.status = "unknown";
}
const changedIds = new Set<string>(load<string[]>(CHANGED_KEY, []));
const removedIds = new Set<string>(load<string[]>(REMOVED_KEY, []));
const starredHere = load<Record<string, boolean>>(STARRED_KEY, {});
const settingsHere = load<Settings>(SETTINGS_CHANGED_KEY, {});
let settings = loadSettings();
let rev = 0; // stations' and notes' revision: changes with them
const audio = new Audio();

// the station the page was left on (?station=6, radio.ts keeps it there), else the first
const fromAddress = Number(new URLSearchParams(location.search).get("station"));
const state: State = {
  source: "SAT",
  preset: presets.includes(fromAddress) ? fromAddress : (presets[0] ?? null),
  on: false,
  playing: false,
  airplay: false,
  title: "",
  service: true,
  muted: false,
  notes: "0",
  beo4note: {n: 0, text: ""},
  stations: "0",
  volume: Math.min(VOLUME_MAX, Math.max(0, Math.round(load(VOLUME_KEY, VOLUME_START)))),
};
// iOS sets no volume from a page (it stays 1): there the device's buttons only
const setVolume = (level: number) => {
  audio.volume = level && 10 ** (((level - VOLUME_MAX) * VOLUME_DB) / 20);
};
setVolume(state.volume!);

const listeners = new Set<(state: State) => void>();
function changed() {
  const copy = {...state};
  setTimeout(() => listeners.forEach(f => f(copy)));
}

audio.addEventListener("playing", () => {
  state.playing = true;
  changed();
  void pollTitle();
});

/** The station's title (the show, the song), from the relay: no clip, the
 * title only. Not while the page is hidden (a call each time). */
async function pollTitle() {
  const preset = state.preset;
  if (!state.playing || document.hidden || byPreset(preset)?.titles === false) return;
  let heard = "";
  try {
    const response = await fetch(`api/identify?preset=${preset}`, {method: "POST"});
    if (!response.ok) return; // rate limited, failed: the title as it was
    heard = (await response.json()).heard || "";
  } catch {
    // offline: no title
  }
  if (!state.playing || state.preset !== preset || heard === state.title) return; // tuned away meanwhile
  state.title = heard;
  changed();
}
setInterval(pollTitle, TITLE_MS);
document.addEventListener("visibilitychange", () => void pollTitle());
// paused from outside the page (the system, a call, headphones out): stopped,
// as the page's stop
audio.addEventListener("pause", () => {
  if (!audio.getAttribute("src") || !state.playing) return; // stopped here already
  stop();
  changed();
});
// a stream that will not play (down, moved): the display shows STOP
audio.addEventListener("error", () => {
  if (!audio.getAttribute("src")) return; // stopped: not an error
  console.warn("stream failed:", audio.src, audio.error?.message);
  stop();
  changed();
});

function stop() {
  audio.pause();
  audio.removeAttribute("src"); // a live stream keeps downloading while paused
  audio.load();
  Object.assign(state, {playing: false, title: ""});
}

// in the click's own call (no await before it): browsers play only on a gesture
// from one stream to the next in place, not stopped between: the lock screen
// keeps its player (the pause the switch fires is ignored: not playing yet)
function tune(preset: number) {
  Object.assign(state, {preset, on: true, playing: false, title: ""});
  audio.src = byPreset(preset)!.url;
  audio.play().catch(() => {}); // a failure comes as the error event
}

function step(by: number) {
  const at = presets.indexOf(state.preset ?? presets[0]);
  tune(presets[(at + by + presets.length) % presets.length]);
}

export function watchState(onState: (state: State) => void, _onLost: () => void): {reconnect(): void; close(): void} {
  listeners.add(onState);
  changed();
  return {reconnect() {}, close: () => void listeners.delete(onState)};
}

export async function sendCommand(cmd: string): Promise<CommandResult> {
  cmd = cmd.trim().toLowerCase();
  const play = /^play ([1-9][0-9]?)$/.exec(cmd);
  const favorite = /^(un)?favorite ([1-9][0-9]?)$/.exec(cmd);
  if (play) {
    if (!presets.includes(Number(play[1]))) return "failed";
    tune(Number(play[1]));
  } else if (cmd === "next" || cmd === "prev") {
    step(cmd === "next" ? 1 : -1);
  } else if (cmd === "go") {
    tune(state.preset ?? presets[0]);
  } else if (cmd === "pause") {
    stop();
  } else if (cmd === "mute") {
    audio.muted = state.muted = !state.muted;
  } else if (cmd === "standby") {
    stop();
    audio.muted = state.muted = false;
    state.on = false;
  } else if (cmd === "volup" || cmd === "voldown") {
    state.volume = Math.min(VOLUME_MAX, Math.max(0, state.volume! + (cmd === "volup" ? 1 : -1)));
    setVolume(state.volume);
    localStorage.setItem(VOLUME_KEY, JSON.stringify(state.volume));
  } else if (favorite) {
    const station = byPreset(Number(favorite[2]));
    if (!station) return "failed";
    if (favorite[1]) favorites.delete(station.name);
    else favorites.add(station.name);
    starredHere[station.name] = !favorite[1];
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    keepUnsent();
    state.stations = String(++rev);
    void sync();
  } else {
    return "failed";
  }
  changed();
  return "sent";
}

export async function fetchStations(): Promise<Station[]> {
  return stations.map(({url: _url, titles: _titles, ...s}) => ({...s, favorite: favorites.has(s.name)}));
}

export async function fetchNotes(): Promise<Note[]> {
  return notes.map(n => ({...n}));
}

export async function changeNotes(change: NotesChange): Promise<Note[] | null> {
  if ("add" in change) {
    const title = String(change.add.title ?? "").slice(0, MAX_TEXT);
    const station = String(change.add.station ?? "").slice(0, MAX_TEXT);
    const preset = stations.find(s => s.name === station)?.preset;
    // noted already: a song's title, or the note being identified there (a
    // show's title names no song: the next one in it is noted again)
    const song = looksLikeSong(title);
    const noted = notes.some(n => n.station === station && (song ? n.title === title : n.status === "identifying"));
    if (!noted) {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const note: Note = {id, time: new Date().toISOString(), title, station, heard: title};
      if (preset != null) {
        note.status = "identifying";
        void identify(id, preset);
      }
      notes.unshift(note);
      changedIds.add(id);
    }
  } else if ("remove" in change) {
    notes = notes.filter(n => n.id !== change.remove);
    removedIds.add(change.remove);
    changedIds.delete(change.remove);
  } else if ("edit" in change) {
    const note = notes.find(n => n.id === change.edit);
    if (!note) return null;
    changedIds.add(note.id);
    if ("title" in change) {
      note.title = String(change.title).trim().slice(0, MAX_TEXT);
      if (note.status === "unknown" && note.title) delete note.status;
    } else {
      note.note = String(change.note).trim().slice(0, MAX_TEXT);
    }
  } else {
    return null;
  }
  saveNotes();
  return fetchNotes();
}

/** The notes kept in this browser, the page told; signed in, sent. */
function saveNotes(send = true) {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  keepUnsent();
  state.notes = String(++rev);
  changed();
  if (send) void sync();
}

/** What is not sent yet, kept for when it can be (offline, the page left). */
function keepUnsent() {
  localStorage.setItem(CHANGED_KEY, JSON.stringify([...changedIds]));
  localStorage.setItem(REMOVED_KEY, JSON.stringify([...removedIds]));
  localStorage.setItem(STARRED_KEY, JSON.stringify(starredHere));
  localStorage.setItem(SETTINGS_CHANGED_KEY, JSON.stringify(settingsHere));
}

export async function fetchSettings(): Promise<Settings> {
  return {...settings};
}

/** The settings changed: kept in this browser; signed in, sent. */
export async function changeSettings(change: Settings): Promise<Settings> {
  settings = {...settings, ...change};
  saveSettings(settings);
  Object.assign(settingsHere, change);
  keepUnsent();
  void sync();
  return {...settings};
}

let signedIn = false;
let syncing = false,
  again = false;

/** The notes changed and removed here to the user's, and theirs back: every
 * device's. One at a time; a change meanwhile, again after. Failed (offline),
 * the changes stay to go with the next. */
async function sync() {
  if (!signedIn) return;
  if (syncing) return void (again = true);
  syncing = true;
  const sent = notes.filter(n => changedIds.has(n.id));
  const sentAs = new Map(sent.map(n => [n.id, JSON.stringify(n)])); // notes are edited in place
  const gone = [...removedIds];
  const stars = {...starredHere},
    chosen = {...settingsHere};
  const body: Changes = {notes: sent, removed: gone, favorites: stars, settings: chosen};
  const put = () => fetch("api/account", {method: "PUT", body: JSON.stringify(body)});
  try {
    let response = await put();
    if (response.status === 401 && (await refreshSession().catch(() => null))) response = await put(); // the token had expired (a phone asleep)
    if (response.ok) {
      const book: Book = await response.json();
      // what was sent is kept there; what changed meanwhile goes next
      for (const n of notes) if (sentAs.get(n.id) === JSON.stringify(n)) changedIds.delete(n.id);
      for (const id of gone) removedIds.delete(id);
      for (const [name, on] of Object.entries(stars)) if (starredHere[name] === on) delete starredHere[name];
      for (const [key, value] of Object.entries(chosen) as [keyof Settings, string][])
        if (settingsHere[key] === value) delete settingsHere[key];
      notes = combine(
        book.notes,
        notes.filter(n => changedIds.has(n.id)),
        [...book.removed, ...removedIds],
      );
      // the user's favorites and settings, with what changed here meanwhile
      const names = starred(book.favorites, starredHere);
      if (names.length !== favorites.size || names.some(n => !favorites.has(n))) {
        favorites = new Set(names);
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(names));
        state.stations = String(++rev);
      }
      settings = {...book.settings, ...settingsHere};
      saveSettings(settings);
      saveNotes(false); // the notes' revision: the settings fetched again with them (notes/notes.ts)
    } else console.warn("notes: HTTP", response.status);
  } catch (error) {
    console.warn("notes:", error);
  }
  syncing = false;
  if (again) {
    again = false;
    void sync();
  }
}

// signed in: this browser's notes and favorites join the user's, its settings
// (if chosen) over theirs; signed out, they stay here
async function signIn(user: unknown) {
  if (signedIn === !!user) return;
  signedIn = !!user;
  if (!user) return;
  for (const n of notes) changedIds.add(n.id);
  for (const name of favorites) starredHere[name] = true;
  Object.assign(settingsHere, settings);
  await sync();
}
onAuthChange((_event, user) => void signIn(user));
// the link in a new account's email lands here (#confirmation_token=...): signed in
void handleAuthCallback()
  .catch(error => console.warn("sign in:", error))
  .then(getUser)
  .then(signIn);
// back on the page: what the other devices noted meanwhile
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void sync();
});

/** Identify a note's song: Shazam's title; not found (or failed), the
 * station's title (the program); none either, "unknown", the title for
 * whoever noted it to write. */
async function identify(id: string, preset: number) {
  let found: {title: string | null; heard: string} = {title: null, heard: ""};
  try {
    const clip = await recordClip(byPreset(preset)!.url).catch(error => {
      console.warn("clip:", error); // no CORS, down: the station's title only
      return new Uint8Array(new ArrayBuffer(0));
    });
    const response = await fetch(`api/identify?preset=${preset}`, {method: "POST", body: clip});
    if (response.ok) found = await response.json();
    else console.warn("identify: HTTP", response.status);
  } catch (error) {
    console.warn("identify:", error);
  }
  const note = notes.find(n => n.id === id);
  if (!note) return; // removed meanwhile
  delete note.status;
  const {title, heard} = found;
  note.heard = heard;
  if (title && notes.some(n => n !== note && n.station === note.station && [n.title, n.identified].includes(title))) {
    notes = notes.filter(n => n !== note); // a song noted already: once
    removedIds.add(note.id);
  } else if (title) {
    note.title = title;
    if (heard) note.show = heard;
  } else if (heard) {
    note.title = heard;
  } else {
    note.status = "unknown";
  }
  changedIds.add(note.id);
  saveNotes();
}

/** A clip of a stream: read for CLIP_MS (a separate download, the <audio>
 * plays on), decoded, as 16 kHz mono s16le PCM. Throws when the stream lets
 * no page read it (no CORS) or does not decode. */
async function recordClip(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CLIP_MS);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    const reader = (await fetch(url, {signal: abort.signal, cache: "no-store"})).body!.getReader();
    while (size < CLIP_BYTES) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
  } catch (error) {
    if (!abort.signal.aborted || !size) throw error; // aborted: long enough
  } finally {
    clearTimeout(timer);
    abort.abort(); // a live stream: stop reading it
  }
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await new Blob(chunks).arrayBuffer());
  // resampled and mixed down to one channel, by rendering it
  const length = Math.floor(Math.min(decoded.duration, CLIP_S) * RATE);
  const context = new OfflineAudioContext(1, length, RATE);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start();
  const samples = (await context.startRendering()).getChannelData(0);
  const pcm = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((x, i) => pcm.setInt16(i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Uint8Array(pcm.buffer);
}

// the same functions as the real API, or this does not compile
({watchState, sendCommand, fetchStations, fetchNotes, changeNotes, fetchSettings, changeSettings}) satisfies Pick<
  typeof Real,
  "watchState" | "sendCommand" | "fetchStations" | "fetchNotes" | "changeNotes" | "fetchSettings" | "changeSettings"
>;

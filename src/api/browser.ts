// The page's API (@api): the radio in the browser (Netlify's build; pnpm run
// dev), the Ouverture's Pi a device on the live channel (live.ts); the stations'
// streams play in an <audio> element, favorites, notes and settings are kept
// in this browser (signed in, also for the user: account.ts). A browser
// cannot read a stream's ICY metadata: the station's title comes from the
// relay while it plays. A song noted is identified as on the Pi: a clip of
// the stream (clip.ts) to Shazam through the relay
// (netlify/functions/identify.mts), which also reads the station's title,
// the program when nothing is found.

import type {CommandResult, Note, NotesChange, Settings, State, Station} from "../types";
import {looksLikeSong} from "../lib/text";
import {SETTINGS_KEYS, load, loadSettings, saveSettings} from "../lib/stored";
import {keepUnsent, startAccount, sync, unsent, type Local} from "./account";
import {SELF, announce, deviceOf, hooks, live, remote, sendTo, setTarget} from "./live";
import {recordClip} from "./clip";
import {playing, setHandle} from "./listeners";
import {countPlayed} from "../lib/played";
import STATIONS from "./stations.json";

// the volume: 0 (silent) to VOLUME_MAX (full), VOLUME_DB a step, as the ear
// hears it (equal steps of amplitude are lost near the top); the radio's
// -6 dB to start, as volume_db on the Pi
const VOLUME_MAX = 20,
  VOLUME_DB = 2,
  VOLUME_START = 17;
const VOLUME_KEY = "radio-web-volume";
const MAX_TEXT = 300; // a note's characters, at most, as on the Pi
const TITLE_MS = 60000; // the station's title asked of the relay this often, playing (a call each)
// the demo's names still: favorites and notes kept from before
const FAVORITES_KEY = "radio-web-demo-favorites";
const NOTES_KEY = "radio-web-demo-notes";

// every station (stations.json, the Pi's too: it fetches the file from the
// site), less those a browser cannot play: http:// is blocked on the https
// page, HLS plays only in Safari
// shortcut: DOWN failed from here on 2026-12-18 (502, TLS); try them again when the stations change
const DOWN = new Set(["KEXP", "SomaFM Groove Salad", "CKUT 90.3"]);
type RawStation = Station & {url: string; titles?: boolean; volume_db?: number};
const playable = (list: RawStation[]) =>
  list.filter(s => s.url.startsWith("https://") && !s.url.includes(".m3u8") && !DOWN.has(s.name));

// the file bundled with the page, at once; refreshStations (below) asks the
// site again shortly after, and again every minute: an admin's edit
// (netlify/functions/adminStations.mts) reaches an open tab without a reload
let stations = playable(STATIONS as RawStation[]);
let presets = stations.map(s => s.preset);
const byPreset = (preset: number | null) => stations.find(s => s.preset === preset);

let favorites = new Set<string>(load<string[]>(FAVORITES_KEY, []));
let notes = load<Note[]>(NOTES_KEY, []);
const IDENTIFY_MS = 60000; // identifying takes seconds: noted longer ago, it was given up
/** Identifying when the page was left (here, or on the device that noted it): no longer, if noted `after` ms ago. */
function giveUp(list: Note[], after = 0) {
  for (const n of list) {
    if (n.status !== "identifying" || Date.now() - Date.parse(n.time) < after) continue;
    delete n.status;
    if (!n.title) n.status = "unknown";
  }
}
giveUp(notes);
let settings = loadSettings();
setHandle(settings.handle, settings.offline); // the others' maps: under it
let rev = 0; // stations' and notes' revision: changes with them
const audio = new Audio();

// controlling another device (the Ouverture): nothing plays in this browser
// for the system's media keys (and the lock screen) to hold onto, so they
// would reach no page at all. A silent loop here instead, playing while the
// device controlled plays and paused while it is (the system sends play or
// pause by what plays here): this page's media session stays the one they
// reach (mediaSession.ts), its keys sent on (radio.ts onKey, live.ts sendTo)
const SILENCE =
  "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
const keepAlive = new Audio(SILENCE);
keepAlive.loop = true;
let wantKeepAlive = false;
function syncKeepAlive(want: boolean) {
  wantKeepAlive = want;
  if (want && keepAlive.paused) keepAlive.play().catch(() => {});
  else if (!want) keepAlive.pause();
}
// no gesture yet when the page loaded already controlling the Ouverture
// (play() refused till one comes): tried again on the first click or key
const retryKeepAlive = () => {
  if (wantKeepAlive && keepAlive.paused) keepAlive.play().catch(() => {});
};
document.addEventListener("pointerdown", retryKeepAlive, {capture: true});
document.addEventListener("keydown", retryKeepAlive, {capture: true});

// the station the page was left on (?station=6, radio.ts keeps it there), else the first
const fromAddress = Number(new URLSearchParams(location.search).get("station"));
const state: State = {
  source: "SAT",
  preset: presets.includes(fromAddress) ? fromAddress : (presets[0] ?? null),
  on: false,
  playing: false,
  airplay: false,
  title: "",
  muted: false,
  notes: "0",
  stations: "0",
  volume: Math.min(VOLUME_MAX, Math.max(0, Math.round(load(VOLUME_KEY, VOLUME_START)))),
};
// iOS sets no volume from a page (it stays 1): there the device's buttons only
const setVolume = (level: number) => {
  audio.volume = level && 10 ** (((level - VOLUME_MAX) * VOLUME_DB) / 20);
};
setVolume(state.volume!);

const listeners = new Set<(state: State) => void>();
/** This browser's state changed: to the other devices, the others' maps, and shown. */
function changed() {
  announce();
  playing(state.playing ? (byPreset(state.preset)?.name ?? "") : "");
  shown();
}
/** What the page shows: this browser's state, or the one's it controls (live.ts). */
function shown() {
  const other = remote();
  const copy: State = other ? {...state, ...other.state} : {...state};
  syncKeepAlive(Boolean(other?.state.playing));
  setTimeout(() => listeners.forEach(f => f(copy)));
}

// the live channel (live.ts): this browser as one of the user's devices
const PLAYBACK = /^(play [1-9][0-9]?|next|prev|go|pause|mute|standby|volup|voldown)$/;
Object.assign(hooks, {
  share: () => {
    const {source, preset, on, playing, airplay, title, muted, volume} = state;
    return {source, preset, on, playing, airplay, title, muted, volume};
  },
  run: (cmd: string) => void command(cmd),
  shown,
  move,
});

/** Another device to control (or this one): what plays goes there, stopped where it was. */
function move(to: string) {
  const from = live.target;
  if (to === from || (to !== SELF && !deviceOf(to))) return;
  const was = from === SELF ? state : deviceOf(from)?.state;
  setTarget(to);
  if (was?.playing && was.preset) {
    if (from === SELF) stop();
    else sendTo(from, "pause");
    if (to === SELF) tune(was.preset); // in the click's call: a gesture, so it may play
    else sendTo(to, `play ${was.preset}`);
  }
  changed();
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

const STATIONS_REFRESH_MS = 60000; // the admin's edit reaches this tab about this soon
/** The site's own stations.json again (the bundled file's baseline, at
 * first): an admin's edit (netlify/functions/adminStations.mts), hidden,
 * added, removed or changed, without a reload. Offline: the baseline stays. */
async function refreshStations() {
  try {
    const response = await fetch("/stations.json", {cache: "no-store", signal: AbortSignal.timeout(5000)});
    if (!response.ok) return;
    const next = playable((await response.json()) as RawStation[]);
    if (JSON.stringify(next) === JSON.stringify(stations)) return;
    const name = byPreset(state.preset)?.name;
    stations = next;
    presets = stations.map(s => s.preset);
    // on: the station tuned to, under its number now (gone: stopped); off: the number, if there is one
    const at = state.on ? stations.find(s => s.name === name) : byPreset(state.preset);
    if (state.on && !at) stop();
    state.preset = at?.preset ?? presets[0] ?? null;
    state.stations = String(++rev);
    changed();
  } catch {
    // offline: the baseline stays
  }
}
// the first list waits for the site's: the bundled one, shown first, flashed in its old order
const firstRefresh = refreshStations();
// not while the page is hidden (a call each time): when it is shown again
const refreshShown = () => void (document.hidden || refreshStations());
setInterval(refreshShown, STATIONS_REFRESH_MS);
document.addEventListener("visibilitychange", refreshShown);
// paused from outside the page (the system, a call, headphones out): paused,
// as the page's pause (a quick resume still in place, its player kept)
audio.addEventListener("pause", () => {
  if (!audio.getAttribute("src") || !state.playing) return; // stopped here already
  pause();
  changed();
});
// a stream that will not play (down, moved): the display shows STOP
audio.addEventListener("error", () => {
  if (!audio.getAttribute("src")) return; // stopped: not an error
  console.warn("stream failed:", audio.src, audio.error?.message);
  stop();
  changed();
});

// the play time: this browser's own audio only, not a device it controls (that one counts its own)
countPlayed(() => (state.playing ? byPreset(state.preset)?.name : undefined));

// paused briefly: the stream kept loaded, so the system's play button (the
// lock screen's too) still has a player to resume at once; PAUSE_KEEP_MS on
// it, cut like a full stop (it would otherwise keep downloading)
const PAUSE_KEEP_MS = 20000;
let keep = 0;

function pause() {
  audio.pause();
  Object.assign(state, {playing: false, title: ""});
  clearTimeout(keep);
  keep = window.setTimeout(detach, PAUSE_KEEP_MS);
}

function detach() {
  audio.removeAttribute("src"); // a live stream keeps downloading while paused
  audio.load();
}

function stop() {
  clearTimeout(keep);
  audio.pause();
  detach();
  Object.assign(state, {playing: false, title: ""});
}

// in the click's own call (no await before it): browsers play only on a gesture
// from one stream to the next in place, not stopped between: the lock screen
// keeps its player (the pause the switch fires is ignored: not playing yet)
function tune(preset: number) {
  const url = byPreset(preset)?.url;
  if (!url) return; // not one a browser can play (the Ouverture's, moved here), or none at all
  clearTimeout(keep);
  Object.assign(state, {preset, on: true, playing: false, title: ""});
  if (audio.getAttribute("src") !== url) audio.src = url; // paused briefly, the same stream: resumed in place
  audio.play().catch(() => {}); // a failure comes as the error event
}

function step(by: number) {
  const at = presets.indexOf(state.preset ?? presets[0]);
  tune(presets[(at + by + presets.length) % presets.length]);
}

/** The state now and at each change, to `onState`; until the function given back is called. */
export function watchState(onState: (state: State) => void): () => void {
  listeners.add(onState);
  changed();
  return () => void listeners.delete(onState);
}

export async function sendCommand(cmd: string): Promise<CommandResult> {
  cmd = cmd.trim().toLowerCase();
  const other = remote();
  if (other && PLAYBACK.test(cmd)) {
    sendTo(other.id, cmd); // its state comes back on the channel
    return "sent";
  }
  return command(cmd);
}

/** A command run in this browser: its keys', or another device's (live.ts). */
function command(cmd: string): CommandResult {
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
    pause();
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
    unsent.starred[station.name] = !favorite[1];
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
  await firstRefresh;
  return stations.map(({url: _url, titles: _titles, volume_db: _volume, ...s}) => ({
    ...s,
    favorite: favorites.has(s.name),
  }));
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
      unsent.notes.add(id);
    }
  } else if ("remove" in change) {
    notes = notes.filter(n => n.id !== change.remove);
    unsent.removed.add(change.remove);
    unsent.notes.delete(change.remove);
  } else if ("edit" in change) {
    const note = notes.find(n => n.id === change.edit);
    if (!note) return null;
    unsent.notes.add(note.id);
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

export async function fetchSettings(): Promise<Settings> {
  return {...settings};
}

/** The settings changed: kept in this browser; signed in, sent. */
export async function changeSettings(change: Settings): Promise<Settings> {
  settings = {...settings, ...change};
  saveSettings(settings);
  setHandle(settings.handle, settings.offline);
  Object.assign(unsent.settings, change);
  keepUnsent();
  void sync();
  return {...settings};
}

// signed in: the user's notes, favorites and settings, with what changed here meanwhile
startAccount(
  (): Local => ({notes, favorites, settings}),
  kept => {
    notes = kept.notes;
    giveUp(notes, IDENTIFY_MS);
    const names = [...kept.favorites];
    if (names.length !== favorites.size || names.some(n => !favorites.has(n))) {
      favorites = kept.favorites;
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(names));
      state.stations = String(++rev);
    }
    settings = kept.settings;
    saveSettings(settings);
    setHandle(settings.handle, settings.offline);
    saveNotes(false); // the notes' revision: the settings fetched again with them (notes/notes.ts)
  },
);

// another tab of this browser changed them: taken, else this one's next change would write its older ones over them
addEventListener("storage", ({key}) => {
  if (key === NOTES_KEY) {
    notes = load<Note[]>(NOTES_KEY, []);
    state.notes = String(++rev);
  } else if (key === FAVORITES_KEY) {
    favorites = new Set(load<string[]>(FAVORITES_KEY, []));
    state.stations = String(++rev);
  } else if (SETTINGS_KEYS.includes(key!)) {
    settings = loadSettings();
    setHandle(settings.handle, settings.offline);
    state.notes = String(++rev); // the settings fetched again with the notes (notes/notes.ts)
  } else return;
  changed();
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
    unsent.removed.add(note.id);
  } else if (title) {
    note.title = title;
    if (heard) note.show = heard;
  } else if (heard) {
    note.title = heard;
  } else {
    note.status = "unknown";
  }
  unsent.notes.add(note.id);
  saveNotes();
}

// pnpm run dev with ?devices: mock devices on a channel in the page (no account
// in dev), to try the head's devices; not in a build
if (import.meta.env.DEV && new URLSearchParams(location.search).has("devices")) void import("./mockDevices");
// ... with ?listeners: others on the map (mockListeners.ts)
if (import.meta.env.DEV && new URLSearchParams(location.search).has("listeners")) void import("./mockListeners");

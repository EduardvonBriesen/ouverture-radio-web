// The browser's API: the radio in the browser, no Pi (the default build,
// Netlify's; pnpm run dev). The same functions as api.ts; the
// stations' streams play in an <audio> element, favorites and notes are kept
// in this browser. No titles: a browser cannot read a stream's ICY metadata.

import type * as Real from "./api";
import type {CommandResult, Note, NotesChange, State, Station} from "./types";
import STATIONS from "./stations.json";

const VOLUME_STEP = 0.1;
const MAX_TEXT = 300;               // a note's characters, at most, as on the Pi
// the demo's names still: favorites and notes kept from before
const FAVORITES_KEY = "radio-web-demo-favorites";
const NOTES_KEY = "radio-web-demo-notes";

const stations = STATIONS as (Station & {url: string})[];
const presets = stations.map(s => s.preset);

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}

let favorites = new Set<string>(load<string[]>(FAVORITES_KEY, []));
let notes = load<Note[]>(NOTES_KEY, []);
let rev = 0;                        // stations' and notes' revision: changes with them
const audio = new Audio();

const state: State = {
  source: "SAT", preset: presets[0] ?? null, on: false, playing: false, airplay: false,
  title: "", service: true, muted: false, notes: "0", beo4note: {n: 0, text: ""}, stations: "0",
};

const listeners = new Set<(state: State) => void>();
function changed() {
  const copy = {...state};
  setTimeout(() => listeners.forEach(f => f(copy)));
}

audio.addEventListener("playing", () => {
  state.playing = true;
  changed();
});
// a stream that will not play (down, moved): the display shows STOP
audio.addEventListener("error", () => {
  if (!audio.getAttribute("src")) return;   // stopped: not an error
  console.warn("stream failed:", audio.src, audio.error?.message);
  stop();
  changed();
});

function stop() {
  audio.pause();
  audio.removeAttribute("src");     // a live stream keeps downloading while paused
  audio.load();
  Object.assign(state, {playing: false, title: ""});
}

// in the click's own call (no await before it): browsers play only on a gesture
function tune(preset: number) {
  stop();
  Object.assign(state, {preset, on: true});
  audio.src = stations.find(s => s.preset === preset)!.url;
  audio.play().catch(() => {});     // a failure comes as the error event
}

function step(by: number) {
  const at = presets.indexOf(state.preset ?? presets[0]);
  tune(presets[(at + by + presets.length) % presets.length]);
}

export function watchState(onState: (state: State) => void, _onLost: () => void): {reconnect(): void} {
  listeners.add(onState);
  changed();
  return {reconnect() {}};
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
    audio.volume = Math.min(1, Math.max(0, audio.volume + (cmd === "volup" ? VOLUME_STEP : -VOLUME_STEP)));
  } else if (favorite) {
    const station = stations.find(s => s.preset === Number(favorite[2]));
    if (!station) return "failed";
    if (favorite[1]) favorites.delete(station.name);
    else favorites.add(station.name);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    state.stations = String(++rev);
  } else {
    return "failed";
  }
  changed();
  return "sent";
}

export async function fetchStations(): Promise<Station[]> {
  return stations.map(({url: _url, ...s}) => ({...s, favorite: favorites.has(s.name)}));
}

export async function fetchNotes(): Promise<Note[]> {
  return notes.map(n => ({...n}));
}

export async function changeNotes(change: NotesChange): Promise<Note[] | null> {
  if ("add" in change) {
    const title = String(change.add.title ?? "").slice(0, MAX_TEXT);
    const station = String(change.add.station ?? "").slice(0, MAX_TEXT);
    if (!notes.some(n => n.title === title && n.station === station)) {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      notes.unshift({id, time: new Date().toISOString(), title, station, heard: title});
    }
  } else if ("remove" in change) {
    notes = notes.filter(n => n.id !== change.remove);
  } else if ("edit" in change) {
    const note = notes.find(n => n.id === change.edit);
    if (!note) return null;
    note.note = String(change.note).trim().slice(0, MAX_TEXT);
  } else {
    return null;
  }
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  state.notes = String(++rev);
  changed();
  return fetchNotes();
}

// the same functions as the real API, or this does not compile
const _same: Pick<typeof Real, "watchState" | "sendCommand" | "fetchStations" | "fetchNotes" | "changeNotes">
  = {watchState, sendCommand, fetchStations, fetchNotes, changeNotes};
void _same;

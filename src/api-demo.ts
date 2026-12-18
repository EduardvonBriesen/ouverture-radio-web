// The demo's API: the radio simulated in the browser, for the page without a
// Pi (the Netlify build, npm run dev:demo). The same functions as api.ts;
// favorites and notes are kept in this browser. Nothing plays.

import type * as Real from "./api";
import type {CommandResult, Note, NotesChange, State, Station} from "./types";
import STATIONS from "./demo-stations.json";

const TUNE_MS = 1200;               // "tuning" before a station "plays"
const TITLE = "DEMO - NO AUDIO";    // what every station "plays"
const MAX_TEXT = 300;               // a note's characters, at most, as on the Pi
const FAVORITES_KEY = "radio-web-demo-favorites";
const NOTES_KEY = "radio-web-demo-notes";

const stations = STATIONS as Station[];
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
let tuning: ReturnType<typeof setTimeout> | undefined;

const state: State = {
  source: "SAT", preset: presets[0] ?? null, on: false, playing: false, airplay: false,
  title: "", service: true, muted: false, notes: "0", beo4note: {n: 0, text: ""}, stations: "0",
};

const listeners = new Set<(state: State) => void>();
function changed() {
  const copy = {...state};
  setTimeout(() => listeners.forEach(f => f(copy)));
}

function tune(preset: number) {
  clearTimeout(tuning);
  Object.assign(state, {preset, on: true, playing: false, title: ""});
  tuning = setTimeout(() => {
    Object.assign(state, {playing: true, title: TITLE});
    changed();
  }, TUNE_MS);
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
    clearTimeout(tuning);
    Object.assign(state, {playing: false, title: ""});
  } else if (cmd === "mute") {
    state.muted = !state.muted;
  } else if (cmd === "standby") {
    clearTimeout(tuning);
    Object.assign(state, {on: false, playing: false, title: "", muted: false});
  } else if (favorite) {
    const station = stations.find(s => s.preset === Number(favorite[2]));
    if (!station) return "failed";
    if (favorite[1]) favorites.delete(station.name);
    else favorites.add(station.name);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    state.stations = String(++rev);
  } else if (cmd !== "volup" && cmd !== "voldown") {
    return "failed";
  }
  changed();
  return "sent";
}

export async function fetchStations(): Promise<Station[]> {
  return stations.map(s => ({...s, favorite: favorites.has(s.name)}));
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

// The radio's HTTP API (beo-radio-web), on the server that serves the page.

import type {CommandResult, Note, NotesChange, Settings, State, Station} from "../types";
import {loadSettings, saveSettings} from "../lib/stored";

const RECONNECT_MS = [500, 1000, 2000, 5000]; // then every 5 s

/**
 * Watch the state over a WebSocket, {source, preset, on, playing, airplay,
 * title, service, muted, beo4note, stations, notes} (stations and notes
 * change whenever those do: fetchStations, fetchNotes): onState(state) when
 * the page connects and whenever it changes; onLost() when the connection
 * drops (it connects again on its own). Returns {reconnect()}: connect anew
 * now (the page shown again after a phone slept: its socket may still say
 * open with the network under it gone, and would never hear another state);
 * close(): no more (the page is gone).
 */
export function watchState(onState: (state: State) => void, onLost: () => void): {reconnect(): void; close(): void} {
  let socket: WebSocket | null = null;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const url = new URL("api/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";

  function connect() {
    clearTimeout(timer);
    timer = undefined;
    socket = new WebSocket(url);
    socket.onmessage = event => {
      tries = 0;
      try {
        onState(JSON.parse(event.data));
      } catch (error) {
        console.error(error);
      }
    };
    socket.onclose = () => {
      socket = null;
      onLost();
      timer = setTimeout(connect, RECONNECT_MS[Math.min(tries++, RECONNECT_MS.length - 1)]);
    };
  }

  /** The socket closed here: no onLost, no retry. */
  function drop() {
    if (!socket) return;
    socket.onclose = socket.onmessage = null;
    socket.close();
    socket = null;
  }

  connect();
  return {
    close() {
      clearTimeout(timer);
      drop();
    },
    reconnect() {
      drop();
      tries = 0;
      connect();
    },
  };
}

/**
 * Send a command: "play 3", next, prev, pause, go, volup, voldown, mute,
 * standby. Resolves to "sent", "busy" (too many keys waiting) or "failed".
 */
export async function sendCommand(cmd: string): Promise<CommandResult> {
  try {
    const response = await fetch("api/cmd", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({cmd}),
    });
    if (response.ok) return "sent";
    return response.status === 429 ? "busy" : "failed";
  } catch {
    return "failed";
  }
}

/**
 * The stations, in preset order: [{preset, name, city, lat, lon, continent,
 * website, instagram, description, favorite, played (ms)}].
 */
export async function fetchStations(): Promise<Station[]> {
  const response = await fetch("api/stations", {cache: "no-store"});
  if (!response.ok) throw new Error(`stations: HTTP ${response.status}`);
  return response.json();
}

/** The songs noted, newest first: [{id, time, title, station, note}]. */
export async function fetchNotes(): Promise<Note[]> {
  const response = await fetch("api/notes", {cache: "no-store"});
  if (!response.ok) throw new Error(`notes: HTTP ${response.status}`);
  return response.json();
}

/**
 * Change the notes: {add: {title, station}}, {remove: id} or
 * {edit: id, note}. Resolves to the notes after it, or null if it failed.
 */
export async function changeNotes(change: NotesChange): Promise<Note[] | null> {
  try {
    const response = await fetch("api/notes", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(change),
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

/** The page's settings: kept in this browser, each its own (not on the Pi). */
export async function fetchSettings(): Promise<Settings> {
  return loadSettings();
}

export async function changeSettings(change: Settings): Promise<Settings> {
  const settings = {...loadSettings(), ...change};
  saveSettings(settings);
  return settings;
}

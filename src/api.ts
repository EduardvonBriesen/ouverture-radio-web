// The radio's HTTP API (beo-radio-web).

/**
 * The current state:
 * {source, preset, on, playing, airplay, title, service, muted, beo4note,
 *  stations, notes}: stations and notes change whenever those do
 * (fetchStations, fetchNotes)
 */
export async function fetchState() {
  const response = await fetch("api/state", {cache: "no-store"});
  if (!response.ok) throw new Error(`state: HTTP ${response.status}`);
  return response.json();
}

const RECONNECT_MS = [500, 1000, 2000, 5000];   // then every 5 s

/**
 * Watch the state (as fetchState) over a WebSocket: onState(state) when
 * the page connects and whenever it changes; onLost() when the connection
 * drops (it connects again on its own). Returns {reconnect()}: connect now
 * if not connected (the page shown again after a phone slept).
 */
export function watchState(onState, onLost) {
  let socket = null;
  let tries = 0;
  let timer = null;
  const url = new URL("api/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";

  function connect() {
    clearTimeout(timer);
    timer = null;
    socket = new WebSocket(url);
    socket.onmessage = event => {
      tries = 0;
      try { onState(JSON.parse(event.data)); } catch (error) { console.error(error); }
    };
    socket.onclose = () => {
      socket = null;
      onLost();
      timer = setTimeout(connect, RECONNECT_MS[Math.min(tries++, RECONNECT_MS.length - 1)]);
    };
  }

  connect();
  return {
    reconnect() {
      if (socket) return;
      tries = 0;
      connect();
    },
  };
}

/**
 * Send a command: "play 3", next, prev, pause, go, volup, voldown, mute,
 * standby. Resolves to "sent", "busy" (too many keys waiting) or "failed".
 */
export async function sendCommand(cmd) {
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
 * website, description, favorite}].
 */
export async function fetchStations() {
  const response = await fetch("api/stations", {cache: "no-store"});
  if (!response.ok) throw new Error(`stations: HTTP ${response.status}`);
  return response.json();
}

/** The songs noted, newest first: [{id, time, title, station, note}]. */
export async function fetchNotes() {
  const response = await fetch("api/notes", {cache: "no-store"});
  if (!response.ok) throw new Error(`notes: HTTP ${response.status}`);
  return response.json();
}

/**
 * Change the notes: {add: {title, station}}, {remove: id} or
 * {edit: id, note}. Resolves to the notes after it, or null if it failed.
 */
export async function changeNotes(change) {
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

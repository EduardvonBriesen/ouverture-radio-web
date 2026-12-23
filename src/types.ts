// What the radio's API (beo-radio-web) sends and takes.

export interface Station {
  preset: number;
  name: string;
  city: string;
  lat: number | null;
  lon: number | null;
  continent: string;
  website: string;
  instagram?: string; // the handle, no @
  description: string;
  favorite?: boolean;
  /** the Pi's: ms played, counted there (the browser build's: lib/played.ts) */
  played?: number;
}

/** A station as the admin store keeps it (netlify/stationsStore.ts): every
 * field above but favorite and played (a listener's own), and the ones no
 * listener sees: its stream (url), whether a browser can read its title
 * (titles: false, as some HLS streams), Beocreate's level for it
 * (volume_db), and hidden (kept, but off every list). */
export interface StoredStation extends Omit<Station, "favorite" | "played"> {
  url: string;
  titles?: boolean;
  volume_db?: number;
  hidden?: boolean;
}

/** The streaming services a song noted opens in. */
export const SERVICES = ["apple", "spotify"] as const;
export type Service = (typeof SERVICES)[number];

/** The page's settings: the streaming service the songs noted open in (none
 * chosen yet, all); the handle the others see this listener by on their
 * maps ("" or none: unseen, lib/listeners.ts), and whether it is offline
 * (not seen, the handle kept). */
export interface Settings {
  service?: Service;
  handle?: string;
  offline?: boolean;
}

/** /api/state and the WebSocket: stations and notes are revisions, they
 * change whenever those do (fetch them again). */
export interface State {
  source: string;
  preset: number | null;
  on: boolean;
  playing: boolean;
  airplay: boolean;
  title: string;
  service: boolean;
  muted: boolean;
  notes: string;
  beo4note: {n: number; text: string} | null;
  stations: string;
  /** the browser build's only: 0-20 (the Pi's is the Ouverture's own, unknown) */
  volume?: number;
}

export interface Note {
  id: string;
  time: string;
  title: string;
  station: string;
  note?: string;
  heard?: string;
  show?: string;
  identified?: string;
  status?: "identifying" | "unknown";
}

export interface Song {
  title: string;
  station: string;
  preset?: number | null;
}

// a note's title edited: the browser build's only (beo-radio-web edits the note)
export type NotesChange = {add: Song} | {remove: string} | {edit: string; note: string} | {edit: string; title: string};

export type CommandResult = "sent" | "busy" | "failed";

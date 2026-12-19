// The page's state and what its keys do: the radio's state (a WebSocket, with
// the station list), the station asked for, the display's feedback, the
// filters and the view. The components show it and call what is here.

import {sendCommand, fetchStations} from "@api";
import type {Explored} from "../globe/globe";
import {notesChanged} from "../notes/notes";
import {store} from "../lib/store";
import {pad, withStation, withoutStation} from "../lib/text";
import type {Song, State, Station} from "../types";

/** The state with its station list (fetched when the state's "stations" changes). */
type Shown = Omit<State, "stations"> & {stations: Station[]};

export const RENDER_MS = 500;       // pending and messages expire on their own
const TUNING_MS = 10000;            // "tuning" until the station plays, at most
const FLASH_MS = 1500;       // VOLUME +/-, STANDBY, NOTED on the display
const MESSAGE_MS = 3000;
const STATIONS_RETRY_MS = 2000;     // /api/stations failed: asked again this soon
const ENTRY_MS = 5000;              // a preset number typed, without Enter, this long
const ENTRY_DIGITS = 2;
const PREVIEW_MS = 100;             // the mouse on a city this long: it plays (not every city brushed past)
// the browser's build has no radio to put in standby: the key is RESET there
export const STANDBY = import.meta.env.MODE === "pi" ? "STANDBY" : "RESET";
const FLASH = {voldown: "VOLUME -", volup: "VOLUME +", standby: STANDBY};

// below the list: globe, info or notes; in the address as #globe,
// #info, #notes (a link or a reload opens the same)
export const VIEWS = ["globe", "info", "notes"];
export const viewFromHash = () => VIEWS.find(v => location.hash === `#${v}`) ?? "globe";

// the list's filters, each on its own, together (the favorites of one
// continent): a continent ("" for all) and the favorites only; in the
// address as ?continent=eu (the key's label) and ?fav=1, none for all
const CONTINENTS: [string, string][] = [["Europe", "EU"], ["North America", "NA"], ["South America", "SA"],
                    ["Africa", "AF"], ["Asia", "AS"], ["Oceania", "OC"]];
const params = new URLSearchParams(location.search);

export const page = store({
  state: null as Shown | null,      // the last state, with the stations (/api/stations)
  pending: null as {preset: number; until: number} | null,   // a station asked for
  flash: null as {text: string; until: number; volume?: boolean} | null,   // a key's feedback
  explore: null as Explored | null,                          // the globe held on a station
  entry: null as {digits: string; until: number} | null,     // a preset number being typed
  hoveredPreset: null as number | null,   // the station hovered or focused in the list
  pointedPreset: null as number | null,   // the station the mouse points at on the globe
  previewing: null as number | null,      // playing as the mouse points at it, not chosen
  view: viewFromHash(),
  continent: CONTINENTS.find(([, label]) =>
    label.toLowerCase() === (params.get("continent") ?? "").toLowerCase())?.[0] ?? "",
  favoritesOnly: params.has("fav"),
  message: "",
});

let stations: Station[] | null = null;   // the station list, fetched when the state's "stations" changes
let stationsRev: string | null = null;
let latest: State | null = null;    // the last state from the Pi, maybe waiting for the stations
let beo4Note: number | null = null; // the state's beo4note.n last seen

// --- what the page shows -------------------------------------------------------------

/** The station playing or asked for. */
export const preset = () => page.pending?.preset ?? page.state?.preset ?? null;
/** The radio on: playing, tuning, or stopped on a station. */
export const radio = () => Boolean(page.state && (page.state.on || page.state.playing || page.pending));
/** Playing or tuning: the one key is STOP then. */
export const playing = () => Boolean(page.state?.playing || page.pending);
export const stationOf = (p: number | null | undefined) => page.state?.stations.find(s => s.preset === p);

/** The station the number typed names, or null. */
export function typedPreset() {
  const p = page.entry ? Number(page.entry.digits) : null;
  return stationOf(p) ? p : null;
}

/** The continents with stations, in CONTINENTS' order. */
export function continentsPresent() {
  const present = new Set(page.state?.stations.map(s => s.continent).filter(Boolean));
  return CONTINENTS.filter(([name]) => present.has(name));
}

/** A station the filters let through. */
export const passes = (s: Station) => (!page.favoritesOnly || Boolean(s.favorite))
  && (!page.continent || s.continent === page.continent);

/** Why the list shows no station. */
export function emptyText() {
  if (!page.state?.stations.length) return "No stations: they come from /etc/beo-sat-radio.toml.";
  const where = page.continent ? ` in ${page.continent}` : "";
  return `No favorites${where} yet: * at the end of a station's row makes it one.`;
}

/** The display's two lines and the tab title for the current state. */
export function describe(): {line1: string; line2: string; title: string} {
  const state = page.state;
  let line1: string, line2: string, title = "OUVERTURE / N.RADIO";
  if (!state) return {line1: "", line2: "", title};
  const station = stationOf(preset());
  if (!state.service) {
    [line1, line2] = ["N.RADIO", "SERVICE OFF"];
  } else if (radio()) {
    line1 = station ? `${pad(station.preset)} ${station.name}` : "N.RADIO";
    const city = station?.city || state.source;
    line2 = page.pending ? "TUNING..."
          : state.playing ? (station ? withoutStation(state.title, station.name) : state.title) || city
          : "STOP";
    if (station) title = state.playing && !page.pending && state.title ? withStation(state.title, station.name) : `${title} / ${station.name}`;
  } else if (state.airplay) {
    [line1, line2] = ["AIRPLAY", state.title || ""];
    title = state.title ? `${state.title} - AirPlay` : "AirPlay";
  } else {                          // idle: a station hovered (list, globe) by name
    const hovered = stationOf(page.hoveredPreset ?? page.pointedPreset);
    [line1, line2] = hovered ? [`${pad(hovered.preset)} ${hovered.name}`, hovered.city] : ["OUVERTURE/N.RADIO", ""];
  }
  if (state.muted) line2 = "MUTE";
  if (page.flash) line2 = page.flash.text;
  // VOLUME +/-, with the level where it is known (the browser build)
  if (page.flash?.volume && state.volume != null) line2 = `VOLUME ${pad(state.volume)}`;
  if (page.entry) {               // a preset number typed: the station it names, and the digits
    const typed = stationOf(Number(page.entry.digits));
    line1 = typed ? `${pad(typed.preset)} ${typed.name}` : "NO STATION";
    line2 = `PRESET ${page.entry.digits}${"-".repeat(ENTRY_DIGITS - page.entry.digits.length)}`;
  }
  if (page.explore) {             // the globe held on a station: its city, then locked
    const {preset: p, locked} = page.explore;
    const explored = stationOf(p);
    line1 = `${pad(p)} ${explored?.name ?? ""}`;
    line2 = state.playing && state.preset === p && !page.pending ? "PLAYING"
          : locked ? "RELEASE TO PLAY" : explored?.city ?? "";
  }
  return {line1, line2, title};
}

/** The song playing as the display shows it: {title, station, preset}, or
 * null (tuning, nothing playing). A station that sends no title: title ""
 * (the Pi identifies it from the stream, with Shazam). */
export function currentSong(): Song | null {
  const state = page.state;
  if (!state || page.pending) return null;
  if (state.playing) return {title: state.title || "", station: stationOf(state.preset)?.name ?? "", preset: state.preset};
  if (state.airplay && state.title) return {title: state.title, station: "AirPlay"};
  return null;
}

/** Pending, feedback and digits typed past their time: gone (every RENDER_MS). */
export function expire() {
  const now = Date.now(), state = page.state;
  if (page.pending && (now > page.pending.until || (state?.playing && state.preset === page.pending.preset)))
    page.pending = null;
  if (page.flash && now > page.flash.until) page.flash = null;
  if (page.entry && now > page.entry.until) page.entry = null;
}

// --- messages and commands ---------------------------------------------------------

let messageTimer: ReturnType<typeof setTimeout> | undefined;
export function showMessage(text: string) {
  page.message = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { page.message = ""; }, MESSAGE_MS);
}

export function flashText(text: string, ms = FLASH_MS) {
  page.flash = {text, until: Date.now() + ms};
}

async function send(cmd: string) {
  const result = await sendCommand(cmd);
  if (result === "busy") showMessage("busy");
  else if (result === "failed") showMessage("not sent");
}

/** A key with a command: its feedback on the display, and sent. */
export function onKey(cmd: string) {
  if (cmd in FLASH) page.flash = {text: FLASH[cmd as keyof typeof FLASH], until: Date.now() + FLASH_MS, volume: cmd.startsWith("vol")};
  void send(cmd);
}

/** A station's key: playing it as previewed, chosen now, not tuned again. */
export function onStation(p: number) {
  clearTimeout(previewTimer);
  if (page.previewing === p) page.previewing = null;
  else choose(p);
}

/** Tune to a station. */
export function choose(p: number) {
  page.previewing = null;
  page.pending = {preset: p, until: Date.now() + TUNING_MS};
  page.flash = null;
  void send(`play ${p}`);
}

/** The station's row brought into view in the list. */
export function scrollToStation(p: number) {
  document.querySelector(`.station[data-preset="${p}"]`)?.scrollIntoView({block: "nearest"});
}

/** Tune to a random station of those the list shows (the filters let
 * through), not the one playing or tuning, unless it is the only one. */
export function playRandom() {
  const current = page.pending?.preset ?? (page.state?.playing ? page.state.preset : null);
  const shown = (page.state?.stations ?? []).filter(passes).map(s => s.preset);
  const others = shown.filter(p => p !== current);
  const pool = others.length ? others : shown;
  if (!pool.length) return showMessage(emptyText());
  const p = pool[Math.floor(Math.random() * pool.length)];
  scrollToStation(p);
  choose(p);
}

/** Make a station a favorite, or no longer; shown at once, kept on the Pi. */
export function toggleFavorite(p: number) {
  const station = stationOf(p);
  if (!station) return;
  const favorite = !station.favorite;
  page.state = {...page.state!, stations: page.state!.stations.map(s => s.preset === p ? {...s, favorite} : s)};
  // the list the next states are shown with, till it is fetched again
  const kept = stations?.find(s => s.preset === p);
  if (kept) kept.favorite = favorite;
  void send(`${favorite ? "favorite" : "unfavorite"} ${p}`);
}

/** Change the filters, and put them in the address (no history entry, as the view). */
export function setFilters(next: {continent?: string; favoritesOnly?: boolean}) {
  if (next.continent !== undefined) page.continent = next.continent;
  if (next.favoritesOnly !== undefined) page.favoritesOnly = next.favoritesOnly;
  const url = new URL(location.href);
  const label = CONTINENTS.find(([name]) => name === page.continent)?.[1].toLowerCase();
  if (label) url.searchParams.set("continent", label);
  else url.searchParams.delete("continent");
  if (page.favoritesOnly) url.searchParams.set("fav", "1");
  else url.searchParams.delete("fav");
  if (url.href !== location.href) history.replaceState(null, "", url);
}

/** Show a view and put it in the address (no history entry: Back leaves the page). */
export function setView(name: string) {
  page.view = name;
  if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
}

// --- previews: a station plays as the mouse points at it, none chosen ---------------

let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewWasOn = false;           // the radio before the preview: back to it after

/** None chosen: nothing plays or tunes, or only a preview. */
export const noneChosen = () => page.previewing != null || !(page.state?.playing || page.pending);

/** The station pointed at plays while none is chosen; pointed at none, the
 * radio goes back to how it was. Only after a click or key on the page:
 * browsers play nothing before. */
export function preview(p: number | null) {
  clearTimeout(previewTimer);
  if (!noneChosen() || navigator.userActivation?.hasBeenActive === false) return;
  if (p == null) {
    if (page.previewing == null) return;
    page.previewing = null;
    page.pending = null;
    void send(previewWasOn ? "pause" : "standby");
    return;
  }
  previewTimer = setTimeout(() => {
    if (!noneChosen() || page.previewing === p) return;
    if (page.previewing == null) previewWasOn = Boolean(page.state?.on);
    choose(p);
    page.previewing = p;
  }, PREVIEW_MS);
}

/** The globe held on a station (or none): shown, and played while none is chosen. */
export function explore(e: Explored | null, held: boolean) {
  const moved = e && e.preset !== page.explore?.preset;
  // a station chosen plays on while the globe is turned (held there till
  // locked and let go, another is chosen: release)
  if (held && page.previewing != null) previewWasOn = false;   // turned off a preview by hand: standby, not back as it was
  page.explore = e;
  preview(e?.preset ?? null);
  if (e && moved) scrollToStation(e.preset);
}

/** A city chosen on the globe, unless it plays or tunes already (previewed: chosen now). */
export function chooseOnGlobe(p: number) {
  clearTimeout(previewTimer);
  page.previewing = null;
  if ((page.pending?.preset ?? (page.state?.playing ? page.state.preset : null)) !== p) choose(p);
}

// --- the state ---------------------------------------------------------------------

export async function onState(next: State) {
  latest = next;
  if (next.stations !== stationsRev) {
    try {
      stations = await fetchStations();
      stationsRev = next.stations;
    } catch {
      // again soon: the Pi sends no state till something changes (unless a newer one came)
      setTimeout(() => { if (latest === next) void onState(next); }, STATIONS_RETRY_MS);
      if (!stations) return showMessage("no connection");
    }
    if (latest !== next) return;    // a newer state came meanwhile
  }
  if (!stations) return;
  page.state = {...next, stations: stations.map(s => ({...s}))};
  // a continent with no key to undo it (all the stations in one, or none in it): all
  const keys = continentsPresent();
  if (keys.length < 2 || !keys.some(([name]) => name === page.continent)) page.continent = "";
  notesChanged(next.notes);
  // the Beo4's note key (GREEN): its outcome on the display, not one from before the page
  const beo4 = next.beo4note?.n ?? 0;
  if (beo4Note !== null && beo4 !== beo4Note && next.beo4note?.text) flashText(next.beo4note.text);
  beo4Note = beo4;
}

// --- the keyboard: a preset number, as on the Beo4 ------------------------------------
// Digits (two at most) show on the display; Enter plays that station,
// Backspace takes the last digit back, Escape forgets them.
// Up and down step through the list (the stations shown): the station
// focused is lit, on the globe and in the info as if hovered; Enter plays it
// (the key's own click), Escape leaves the list.

/** Focus the station before (-1) or after (+1) the one focused; from outside
 * the list, the one playing or else the first. */
function stepList(step: number) {
  const buttons = [...document.querySelectorAll<HTMLElement>(".stations li:not([hidden]) .station")];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  let next;
  if (at >= 0) next = buttons[Math.min(buttons.length - 1, Math.max(0, at + step))];
  else next = buttons.find(b => b.classList.contains("selected")) ?? buttons[0];
  next.focus({preventScroll: true});
  next.scrollIntoView({block: "nearest"});
}

export function onKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || !page.state) return;
  if ((event.target as Element).closest?.("input, textarea")) return;   // a note being typed
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    page.entry = null;
    stepList(event.key === "ArrowUp" ? -1 : 1);
    event.preventDefault();
    return;
  }
  const focused = document.activeElement as HTMLElement | null;
  if (event.key === "Escape" && !page.entry && focused?.classList.contains("station")) {
    focused.blur();
    return;
  }
  const digits = page.entry?.digits ?? "";
  if (/^[0-9]$/.test(event.key)) {
    if (digits.length < ENTRY_DIGITS) page.entry = {digits: digits + event.key, until: Date.now() + ENTRY_MS};
  } else if (!page.entry) {
    return;                         // Enter and the rest as ever (a focused key)
  } else if (event.key === "Enter") {
    const p = Number(digits);
    page.entry = null;
    if (stationOf(p)) choose(p);
    else showMessage(`no station ${digits}`);
  } else if (event.key === "Backspace") {
    page.entry = digits.length > 1 ? {digits: digits.slice(0, -1), until: Date.now() + ENTRY_MS} : null;
  } else if (event.key === "Escape") {
    page.entry = null;
  } else {
    return;
  }
  event.preventDefault();
}

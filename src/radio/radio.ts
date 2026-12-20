// The page's state and what its keys do: the radio's state (a WebSocket, with
// the station list), the station asked for, the display's feedback, the
// filters and the view. The components show it and call what is here; the
// keyboard's keys are in keyboard.ts.

import {sendCommand, fetchStations} from "@api";
import {batch, effect} from "@preact/signals";
import type {Explored} from "../globe/globe";
import {notesChanged} from "../notes/notes";
import {store} from "../lib/store";
import {countPlayed} from "../lib/played";
import {pad, withStation, withoutStation} from "../lib/text";
import {maySound} from "../ui/sound";
import type {Song, State, Station} from "../types";
import {WIDE_MEDIA} from "../ui/media";

/** The state with its station list (fetched when the state's "stations" changes). */
type Shown = Omit<State, "stations"> & {stations: Station[]};

export const RENDER_MS = 500; // pending and messages expire on their own
const TUNING_MS = 10000; // "tuning" until the station plays, at most
const FLASH_MS = 1500; // VOLUME +/-, STANDBY, NOTED on the display
const MESSAGE_MS = 3000;
const STATIONS_RETRY_MS = 2000; // /api/stations failed: asked again this soon
export const ENTRY_MS = 5000; // a preset number typed, without Enter, this long
export const ENTRY_DIGITS = 2;
const PREVIEW_MS = 100; // the mouse on a city this long: it plays (not every city brushed past)
// the browser's build has no radio to put in standby: the key is RESET there
export const STANDBY = import.meta.env.MODE === "pi" ? "STANDBY" : "RESET";
const FLASH = {voldown: "VOLUME -", volup: "VOLUME +", standby: STANDBY};

// a wide screen: two columns, the globe on the right of the page, INFO or
// NOTES below the list (App.css, GlobeView.css)
const WIDE = window.matchMedia?.(WIDE_MEDIA);
// below the list: globe (not on a wide screen), info, notes or config; in the address
// as #info, #notes, #config (a link or a reload opens the same), none for the default:
// the globe, the info on a wide screen
export const VIEWS = ["globe", "info", "notes", "config"];
export const viewFromHash = () =>
  VIEWS.find(v => v !== "globe" && location.hash === `#${v}`) ?? (WIDE?.matches ? "info" : "globe");
if (location.hash === "#globe") history.replaceState(null, "", location.pathname + location.search); // an old link

// the list's filters, each on its own, together (the favorites of one
// continent): a continent ("" for all) and the favorites only; in the
// address as ?continent=eu (the key's label) and ?fav=1, none for all
const CONTINENTS: [string, string][] = [
  ["Europe", "EU"],
  ["North America", "NA"],
  ["South America", "SA"],
  ["Africa", "AF"],
  ["Asia", "AS"],
  ["Oceania", "OC"],
];
const params = new URLSearchParams(location.search);

export const page = store({
  state: null as Shown | null, // the last state, with the stations (/api/stations)
  pending: null as {preset: number; until: number} | null, // a station asked for
  flash: null as {text: string; until: number; volume: boolean} | null, // a key's feedback
  explore: null as Explored | null, // the globe held on a station
  entry: null as {digits: string; until: number} | null, // a preset number being typed
  hoveredPreset: null as number | null, // the station hovered or focused in the list
  pointedPreset: null as number | null, // the station the mouse points at on the globe
  previewing: null as number | null, // playing as the mouse points at it, not chosen
  returnTo: null as number | null, // the station before a preview: shown, and START plays it, till another is chosen
  scrollTo: null as {preset: number} | null, // a row to bring into view (StationList): new each time
  view: viewFromHash(),
  wide: WIDE?.matches ?? false, // the globe beside the page, not a view below the list
  continent:
    CONTINENTS.find(([, label]) => label.toLowerCase() === (params.get("continent") ?? "").toLowerCase())?.[0] ?? "",
  favoritesOnly: params.has("fav"),
  message: "",
  device: "OUVERTURE", // the device the page plays on, by name, before /N.RADIO on the idle display (config/Devices.tsx; the Pi's: the Ouverture)
});

let stations: Station[] | null = null; // the station list, fetched when the state's "stations" changes
let stationsRev: string | null = null;
let latest: State | null = null; // the last state from the Pi, maybe waiting for the stations
let beo4Note: number | null = null; // the state's beo4note.n last seen

// the Pi's page: the Pi's play time counted here (the browser build counts its
// own audio, api/browser.ts). shortcut: each page open counts it, till the Pi counts its own
if (import.meta.env.MODE === "pi")
  countPlayed(() => (page.state?.playing && !page.pending ? stationOf(page.state.preset)?.name : undefined));

// --- what the page shows -------------------------------------------------------------

/** The station playing or asked for; stopped, the one before a preview (the radio stays on the one previewed). */
export const preset = () =>
  page.pending?.preset ??
  (page.state?.playing ? page.state.preset : null) ??
  page.returnTo ??
  page.state?.preset ??
  null;
/** The radio on: playing, tuning, or stopped on a station. */
export const radio = () => Boolean(page.state && (page.state.on || page.state.playing || page.pending));
/** Playing or tuning: the one key is STOP then. */
export const playing = () => Boolean(page.state?.playing || page.pending);
/** The station playing or tuning, or null (stopped on one: none). */
const tuned = () => page.pending?.preset ?? (page.state?.playing ? page.state.preset : null);
export const stationOf = (p: number | null | undefined) => page.state?.stations.find(s => s.preset === p);
/** The station lit as chosen in the list: not one previewed (the one before it, if the radio was on). */
export const selectedPreset = () =>
  page.previewing != null ? (previewWasOn ? page.returnTo : null) : radio() ? preset() : null;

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
export const passes = (s: Station) =>
  (!page.favoritesOnly || Boolean(s.favorite)) && (!page.continent || s.continent === page.continent);

/** Why the list shows no station. */
export function emptyText() {
  if (!page.state?.stations.length) return "No stations: they come from /etc/beo-sat-radio.toml.";
  const where = page.continent ? ` in ${page.continent}` : "";
  return `No favorites${where} yet: * at the end of a station's row makes it one.`;
}

/** The display's two lines, its corner (STOP; a key's word comes first) and the tab title for the current state. */
export function describe(): {line1: string; line2: string; corner: string; title: string} {
  const state = page.state;
  let line1: string,
    line2: string,
    corner = "",
    title = "OUVERTURE / N.RADIO";
  if (!state) return {line1: "", line2: "", corner, title};
  const station = stationOf(preset());
  if (!state.service) {
    [line1, line2] = ["N.RADIO", "SERVICE OFF"];
  } else if (radio()) {
    line1 = station ? `${pad(station.preset)} ${station.name}` : "N.RADIO";
    const city = station?.city || state.source;
    line2 = page.pending
      ? "TUNING..."
      : state.playing
        ? (station ? withoutStation(state.title, station.name) : state.title) || city
        : city;
    if (!playing()) corner = "STOP"; // stopped on the station: its city below
    if (station)
      title =
        state.playing && !page.pending && state.title
          ? withStation(state.title, station.name)
          : `${title} / ${station.name}`;
  } else if (state.airplay) {
    [line1, line2] = ["AIRPLAY", state.title || ""];
    title = state.title ? `${state.title} - AirPlay` : "AirPlay";
  } else {
    // idle: a station hovered (list, globe) by name
    const hovered = stationOf(page.hoveredPreset ?? page.pointedPreset);
    [line1, line2] = hovered
      ? [`${pad(hovered.preset)} ${hovered.name}`, hovered.city]
      : [`${page.device}/N.RADIO`, ""];
  }
  if (state.muted) line2 = "MUTE";
  if (page.flash) line2 = page.flash.text;
  // VOLUME +/-, with the level where it is known (the browser build)
  if (page.flash?.volume && state.volume != null) line2 = `VOLUME ${pad(state.volume)}`;
  if (page.entry) {
    // a preset number typed: the station it names, and the digits
    const typed = stationOf(Number(page.entry.digits));
    corner = ""; // another station on the display: not the one stopped
    line1 = typed ? `${pad(typed.preset)} ${typed.name}` : "NO STATION";
    line2 = `PRESET ${page.entry.digits}${"-".repeat(ENTRY_DIGITS - page.entry.digits.length)}`;
  }
  if (page.explore) {
    // the globe held on a station: its city, then locked; PLAYING only for
    // the station chosen (one played as a preview is not, till let go)
    const {preset: p, locked} = page.explore;
    const explored = stationOf(p);
    corner = "";
    line1 = `${pad(p)} ${explored?.name ?? ""}`;
    line2 =
      state.playing && state.preset === p && !page.pending && page.previewing !== p
        ? "PLAYING"
        : locked
          ? "RELEASE TO PLAY"
          : (explored?.city ?? "");
  }
  return {line1, line2, corner, title};
}

/** The song playing as the display shows it: {title, station, preset}, or
 * null (tuning, nothing playing). A station that sends no title: title ""
 * (the Pi identifies it from the stream, with Shazam). */
export function currentSong(): Song | null {
  const state = page.state;
  if (!state || page.pending) return null;
  if (state.playing)
    return {title: state.title || "", station: stationOf(state.preset)?.name ?? "", preset: state.preset};
  if (state.airplay && state.title) return {title: state.title, station: "AirPlay"};
  return null;
}

/** Pending, feedback and digits typed past their time: gone (every RENDER_MS). */
export function expire() {
  const now = Date.now(),
    state = page.state;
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
  messageTimer = setTimeout(() => {
    page.message = "";
  }, MESSAGE_MS);
}

/** A word on the display's second line for a while; volume: the level shown where it is known. */
export function flashText(text: string, ms = FLASH_MS, volume = false) {
  page.flash = {text, until: Date.now() + ms, volume};
}

async function send(cmd: string) {
  const result = await sendCommand(cmd);
  if (result === "busy") showMessage("busy");
  else if (result === "failed") showMessage("not sent");
}

/** A key with a command: its feedback on the display, and sent. */
export function onKey(cmd: string) {
  // after a preview the radio is on the station previewed: START plays the one chosen
  if (cmd === "go" && page.returnTo != null && page.returnTo !== page.state?.preset) return choose(page.returnTo);
  if (cmd in FLASH) flashText(FLASH[cmd as keyof typeof FLASH], FLASH_MS, cmd.startsWith("vol"));
  // RESET (the browser's): no station chosen any more (the Pi's STANDBY keeps it)
  if (cmd === "standby" && STANDBY === "RESET") setParams({station: null});
  void send(cmd);
}

/** A station's key: playing it as previewed, chosen now, not tuned again. */
export function onStation(p: number) {
  clearTimeout(previewTimer);
  if (page.previewing === p) {
    page.previewing = null;
    select(p);
  } else choose(p);
}

/** A station chosen (not previewed): the radio's from now on, in the address (?station=6). */
function select(p: number) {
  page.returnTo = null;
  setParams({station: String(p)});
}

/** Choose a station: tuned, and in the address. */
export function choose(p: number) {
  select(p);
  tune(p);
}

/** Tune to a station (a preview too: not chosen). */
function tune(p: number) {
  page.previewing = null;
  page.pending = {preset: p, until: Date.now() + TUNING_MS};
  page.flash = null;
  void send(`play ${p}`);
}

/** The station's row brought into view in the list (StationList does). */
export function scrollToStation(p: number) {
  page.scrollTo = {preset: p};
}

/** Tune to a random station of those the list shows (the filters let
 * through), not the one playing or tuning, unless it is the only one. */
export function playRandom() {
  const shown = (page.state?.stations ?? []).filter(passes).map(s => s.preset);
  const others = shown.filter(p => p !== tuned());
  const pool = others.length ? others : shown;
  if (!pool.length) return showMessage(emptyText());
  const p = pool[Math.floor(Math.random() * pool.length)];
  scrollToStation(p);
  choose(p);
}

/** Make a station a favorite, or no longer; shown at once, kept by the API. */
export function toggleFavorite(p: number) {
  const station = stationOf(p);
  if (!station || !stations) return;
  const favorite = !station.favorite;
  // the list the next states are shown with too, till it is fetched again
  stations = stations.map(s => (s.preset === p ? {...s, favorite} : s));
  page.state = {...page.state!, stations};
  void send(`${favorite ? "favorite" : "unfavorite"} ${p}`);
}

/** Change the filters (the address follows). */
export function setFilters(next: {continent?: string; favoritesOnly?: boolean}) {
  if (next.continent !== undefined) page.continent = next.continent;
  if (next.favoritesOnly !== undefined) page.favoritesOnly = next.favoritesOnly;
}

/** Values in the address's query, none to take one out (no history entry, as the view). */
function setParams(values: Record<string, string | null | undefined>) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  url.search = url.searchParams.toString().replace(/=(?=&|$)/g, ""); // a flag as it came: ?devices, not ?devices=
  if (url.href !== location.href) history.replaceState(null, "", url);
}

// the filters in the address as they change: ?continent=eu, ?fav=1 (the
// station chosen too, by select: ?station=6, chosen when the page loads)
effect(() => {
  setParams({
    continent: CONTINENTS.find(([name]) => name === page.continent)?.[1].toLowerCase(),
    fav: page.favoritesOnly ? "1" : null,
  });
});

// the station in the address when the page loaded: chosen, never played
// (the page plays nothing by itself, the Pi's neither): START plays it
let fromAddress: number | null = params.has("station") ? Number(params.get("station")) : null;

/** The address's station chosen, once, when the stations are there: START
 * plays it (as the station before a preview); one playing already: chosen;
 * no such station: out of the address. */
function chooseFromAddress() {
  if (fromAddress == null || !page.state) return;
  const p = fromAddress;
  fromAddress = null;
  if (!stationOf(p)) return setParams({station: null});
  select(p);
  if (tuned() !== p) page.returnTo = p;
}

/** Show a view and put it in the address (no history entry: Back leaves the page). */
export function setView(name: string) {
  page.view = name;
  const hash = name === "globe" ? "" : `#${name}`;
  if (location.hash !== hash) history.replaceState(null, "", hash || location.pathname + location.search);
}

// narrowed or widened past it: the globe moves, and the default view with it
WIDE?.addEventListener("change", () =>
  batch(() => {
    page.wide = WIDE.matches;
    page.view = viewFromHash();
  }),
);

// --- previews: a station plays as the mouse points at it, none chosen ---------------

let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewWasOn = false; // the radio before the preview: back to it after
let previewEnded: number | null = null; // the station last previewed, till the radio stops it

/** None chosen: nothing plays or tunes, or only a preview. */
export const noneChosen = () => page.previewing != null || !(page.state?.playing || page.pending);

/** A station hovered or focused outside the list (a note's station), as in it:
 * shown (the display, the globe, the info; lit in the list, brought into view
 * there, as one pointed at on the globe) and, by a mouse, previewed; null: left. */
export function hoverStation(p: number | null, mouse: boolean) {
  page.hoveredPreset = p;
  if (mouse) preview(p);
  if (p != null) scrollToStation(p);
}

/** The station pointed at plays while none is chosen; pointed at none, the
 * radio goes back to how it was. Only after a click or key on the page:
 * browsers play nothing before. */
export function preview(p: number | null) {
  clearTimeout(previewTimer);
  if (!noneChosen() || !maySound()) return;
  if (p == null) {
    if (page.previewing == null) return;
    // together: never a moment chosen (the address takes no preview)
    previewEnded = page.previewing;
    batch(() => {
      page.previewing = null;
      page.pending = null;
    });
    void send(previewWasOn ? "pause" : "standby");
    return;
  }
  previewTimer = setTimeout(() => {
    if (!noneChosen() || page.previewing === p) return;
    if (page.previewing == null) {
      previewWasOn = Boolean(page.state?.on);
      page.returnTo = page.state?.preset ?? null;
    }
    batch(() => {
      tune(p);
      page.previewing = p;
    });
  }, PREVIEW_MS);
}

/** The globe held on a station (or none): shown, and played while none is chosen. */
export function explore(e: Explored | null, held: boolean) {
  const moved = e && e.preset !== page.explore?.preset;
  // a station chosen plays on while the globe is turned (held there till
  // locked and let go, another is chosen: release)
  if (held && page.previewing != null) previewWasOn = false; // turned off a preview by hand: standby, not back as it was
  page.explore = e;
  preview(e?.preset ?? null);
  if (e && moved) scrollToStation(e.preset);
}

/** A city chosen on the globe, unless it plays or tunes already (previewed: chosen now). */
export function chooseOnGlobe(p: number) {
  clearTimeout(previewTimer);
  page.previewing = null;
  if (tuned() !== p) choose(p);
  else select(p);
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
      setTimeout(() => {
        if (latest === next) void onState(next);
      }, STATIONS_RETRY_MS);
      if (!stations) return showMessage("no connection");
    }
    if (latest !== next) return; // a newer state came meanwhile
  }
  if (!stations) return;
  page.state = {...next, stations}; // the same list till it changes: never changed inside
  // the radio playing another station (its remote, the media keys): that one
  // is the radio's now; the one just previewed, still playing, is not
  if (!next.playing) previewEnded = null;
  else if (page.previewing == null && next.preset !== previewEnded) page.returnTo = null;
  // a continent with no key to undo it (all the stations in one, or none in it): all
  const keys = continentsPresent();
  if (keys.length < 2 || !keys.some(([name]) => name === page.continent)) page.continent = "";
  chooseFromAddress();
  notesChanged(next.notes);
  // the Beo4's note key (GREEN): its outcome on the display, not one from before the page
  const beo4 = next.beo4note?.n ?? 0;
  if (beo4Note !== null && beo4 !== beo4Note && next.beo4note?.text) flashText(next.beo4note.text);
  beo4Note = beo4;
}

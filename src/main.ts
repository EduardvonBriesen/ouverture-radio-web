// The Ouverture radio page: watches the state (a WebSocket), shows it on the dot-matrix
// display, the station list, the tab title and the globe; sends the keys.

import {watchState, sendCommand, fetchStations, fetchNotes, changeNotes} from "@api";
import {DotMatrix, textDot} from "./matrix";
import {Globe, type Explored} from "./globe";
import {installCaret} from "./caret";
import {installHoverSound, blip, click} from "./sound";
import type {Note, Song, State, Station} from "./types";

/** The state with its station list (fetched when the state's "stations" changes). */
type Shown = Omit<State, "stations"> & {stations: Station[]};

const RENDER_MS = 500;              // pending and messages expire on their own
const TUNING_MS = 10000;            // "tuning" until the station plays, at most
const FLASH_MS = 1500;              // VOLUME +/-, STANDBY, NOTED on the display
const MESSAGE_MS = 3000;
const FOUND_MS = 8000;              // a song identified: its title on the display
const PRESS_MS = 120;
const STATIONS_RETRY_MS = 2000;     // /api/stations failed: asked again this soon
// the browser's build has no radio to put in standby: the key is RESET there
const STANDBY = import.meta.env.MODE === "pi" ? "STANDBY" : "RESET";
const FLASH = {voldown: "VOLUME -", volup: "VOLUME +", standby: STANDBY};
const ENTRY_MS = 5000;              // a preset number typed, without Enter, this long
const ENTRY_DIGITS = 2;
const EDGE_PX = 40;                 // the mouse this near the list's top or bottom scrolls it
const EDGE_SPEED = 500;             // px a second at the very edge

// the page's elements, all in index.html
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);
const pad = (n: number) => String(n).padStart(2, "0");

const css = getComputedStyle(document.documentElement);
const color = (name: string) => css.getPropertyValue(name).trim();

const display = new DotMatrix($<HTMLCanvasElement>("display"), {on: color("--lcd"), off: color("--lcd-off")});
const globe = createGlobe();

let state: Shown | null = null;     // the last state, with the stations (/api/stations)
let stations: Station[] | null = null;   // the station list, fetched when the state's "stations" changes
let stationsRev: string | null = null;
let latest: State | null = null;    // the last state from the Pi, maybe waiting for the stations
let pending: {preset: number; until: number} | null = null;   // a station asked for
let flash: {text: string; until: number; volume?: boolean} | null = null;   // a key's feedback
let explore: Explored | null = null;                          // the globe held on a station
let entry: {digits: string; until: number} | null = null;     // a preset number being typed
let hoveredPreset: number | null = null;   // the station hovered or focused in the list
let hoveredKey: HTMLElement | null = null;   // a key hovered or focused: what it does
let pointedPreset: number | null = null;   // the station the mouse points at on the globe
let previewing: number | null = null;      // playing as the mouse points at it on the globe, not chosen
// below the list: globe, info or notes; in the address as #globe,
// #info, #notes (a link or a reload opens the same)
const VIEWS = ["globe", "info", "notes"];
const viewFromHash = () => VIEWS.find(v => location.hash === `#${v}`) ?? "globe";
let view = viewFromHash();
let notes: Note[] = [];             // the songs noted, newest first (/api/notes)
// the streaming service the songs noted open in: the one first chosen, kept
// in the browser; until then, both
const SERVICE_KEY = "radio-web-service";
let service = localStorage.getItem(SERVICE_KEY);
let notesRev: string | null = null;                // the state's "notes" when they were fetched

// the list's filters, each on its own, together (the favorites of one
// continent): a continent ("" for all) and the favorites only; in the
// address as ?continent=eu (the key's label) and ?fav=1, none for all
const CONTINENTS: [string, string][] = [["Europe", "EU"], ["North America", "NA"], ["South America", "SA"],
                    ["Africa", "AF"], ["Asia", "AS"], ["Oceania", "OC"]];
const params = new URLSearchParams(location.search);
let continent = CONTINENTS.find(([, label]) =>
  label.toLowerCase() === (params.get("continent") ?? "").toLowerCase())?.[0] ?? "";
let favoritesOnly = params.has("fav");

/** Put the filters in the address (no history entry, as the view). */
function filtersToAddress() {
  const url = new URL(location.href);
  const label = CONTINENTS.find(([name]) => name === continent)?.[1].toLowerCase();
  if (label) url.searchParams.set("continent", label);
  else url.searchParams.delete("continent");
  if (favoritesOnly) url.searchParams.set("fav", "1");
  else url.searchParams.delete("fav");
  if (url.href !== location.href) history.replaceState(null, "", url);
}

/** The parts of the globe the page uses: a stand-in when it cannot be made. */
type PageGlobe = Pick<Globe, "setStations" | "setActive" | "setPlaying" | "setChosen" | "hover" | "onExplore" | "onPoint" | "onChoose" | "onRelease" | "artwork">;

function createGlobe(): PageGlobe {
  try {
    return new Globe($<HTMLCanvasElement>("globe"), {
      colors: {on: color("--lcd"), off: color("--lcd-off"), selected: color("--sel")},
      pitch: () => display.pitch,
      // where the display's dots start: the globe's on the same grid
      origin: () => { const box = $("display").getBoundingClientRect(); return {x: box.left + display.left(), y: box.top}; },
    });
  } catch (error) {                 // the page works without it
    console.error("globe:", error);
    $("globe").hidden = true;
    return {setStations() {}, setActive() {}, setPlaying() {}, setChosen() {}, hover() {}, onExplore: null, onPoint: null, onChoose: null, onRelease: null,
            artwork: () => ""};
  }
}

// --- messages and commands ---------------------------------------------------------

let messageTimer: ReturnType<typeof setTimeout> | undefined;
function showMessage(text: string) {
  $("message").textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $("message").textContent = ""; }, MESSAGE_MS);
}

async function send(cmd: string) {
  const result = await sendCommand(cmd);
  if (result === "busy") showMessage("busy");
  else if (result === "failed") showMessage("not sent");
}

function press(button: HTMLElement) {
  button.classList.add("pressed");
  setTimeout(() => button.classList.remove("pressed"), PRESS_MS);
}

function onKey(button: HTMLElement) {
  const cmd = button.dataset.cmd ?? "";
  if (cmd in FLASH) flash = {text: FLASH[cmd as keyof typeof FLASH], until: Date.now() + FLASH_MS, volume: cmd.startsWith("vol")};
  send(cmd);
}

function onStation(button: HTMLElement) {   // playing it as previewed: chosen now, not tuned again
  const preset = Number(button.dataset.preset);
  clearTimeout(previewTimer);
  if (previewing === preset) previewing = null;
  else choose(preset);
}

/** Tune to a station. */
function choose(preset: number) {
  previewing = null;
  pending = {preset, until: Date.now() + TUNING_MS};
  flash = null;
  send(`play ${preset}`);
}

/** Tune to a random station of those the list shows (the filters let
 * through), not the one playing or tuning, unless it is the only one. */
function playRandom() {
  const current = pending?.preset ?? (state?.playing ? state.preset : null);
  const shown = [...$("stations").children as HTMLCollectionOf<HTMLElement>].filter(item => !item.hidden)
    .map(item => item.querySelector<HTMLElement>("button[data-preset]")!);
  const others = shown.filter(button => Number(button.dataset.preset) !== current);
  const pool = others.length ? others : shown;
  if (!pool.length) return showMessage(emptyText());
  const button = pool[Math.floor(Math.random() * pool.length)];
  button.scrollIntoView({block: "nearest"});
  choose(Number(button.dataset.preset));
  render();
}

// --- the station list ----------------------------------------------------------------

let listSignature = "";
function renderStationList(stations: Station[]) {
  // favorites change on the rows (markStations), not by building them anew
  const signature = JSON.stringify(stations.map(({favorite, ...s}) => s));
  if (signature === listSignature) return;
  listSignature = signature;
  const template = $<HTMLTemplateElement>("station-template");
  $("stations").replaceChildren(...stations.map(s => {
    const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const button = item.querySelector<HTMLElement>(".station")!;
    button.dataset.preset = String(s.preset);
    const num = document.createElement("span");
    num.className = "num";                 // hidden on a phone (style.css)
    num.textContent = `${pad(s.preset)}  `;
    button.querySelector(".name")!.replaceChildren(num, s.name);
    button.querySelector(".city")!.textContent = s.city || "";
    item.dataset.continent = s.continent || "";
    item.querySelector<HTMLElement>(".fav")!.dataset.fav = String(s.preset);
    return item;
  }));
  renderContinents(stations);
}

// a key hovered or focused, anywhere: what it does (its label), on the
// display's line; not a station's (it shows the station)
for (const [type, on] of [["pointerover", true], ["focusin", true], ["pointerout", false], ["focusout", false]] as const)
  document.addEventListener(type, event => {
    const key = on ? (event.target as Element).closest?.<HTMLElement>("button:not(.station)") ?? null : null;
    if (key === hoveredKey) return;
    hoveredKey = key;
    render();
  });

/** The filter keys: all, then the continents with stations, in CONTINENTS'
 * order (when there are two or more), then ? for a random station of
 * those shown, and * for the favorites. */
function renderContinents(stations: Station[]) {
  const present = new Set(stations.map(s => s.continent).filter(Boolean));
  const keys = CONTINENTS.filter(([name]) => present.has(name));
  if (keys.length < 2 || !present.has(continent)) continent = "";   // no key to undo it
  const key = (data: Record<string, string>, label: string, title: string) => {
    const button = document.createElement("button");
    button.type = "button";
    Object.assign(button.dataset, data);
    button.textContent = label;
    button.setAttribute("aria-label", title);
    button.dataset.word ??= title.replace(/^(\w)\w* /, "$1.");   // on the display: North America, N.America
    return button;
  };
  $("continents").replaceChildren(...(keys.length < 2 ? [] : [
    key({continent: "", word: "All"}, "ALL", "All continents"),
    ...keys.map(([name, label]) => key({continent: name}, label, name)),
  ]), key({random: ""}, "?", "Random"),
      key({favorites: ""}, "*", "Favorites"));
  filterStations();
  spreadKeys();
}

/** The keys spread over their rows as justified monospaced text: every gap
 * whole characters (the wider gaps first), so each key's text stays on the
 * page's grid of characters (a character: 6 of the font's 8 dots an em). */
function spreadKeys() {
  for (const row of document.querySelectorAll<HTMLElement>(".keys, .continents")) {
    const keys = ([...row.children] as HTMLElement[]).filter(k => k.getClientRects().length);   // not hidden, nor by style.css
    keys.forEach(k => { k.style.marginLeft = ""; });
    const ch = parseFloat(getComputedStyle(row).fontSize) * 6 / 8;
    const chars = (el: Element) => Math.round(el.getBoundingClientRect().width / ch);
    const gaps = keys.length - 1;
    if (gaps < 1) continue;
    const free = Math.max(0, chars(row) - keys.reduce((n, k) => n + chars(k), 0));
    keys.slice(1).forEach((k, i) => {
      k.style.marginLeft = `${Math.floor(free / gaps) + (i < free % gaps ? 1 : 0)}ch`;
    });
  }
}

/** Show the stations the filters let through; light their keys. */
function filterStations() {
  for (const item of $("stations").children as HTMLCollectionOf<HTMLElement>)
    item.hidden = (favoritesOnly && item.dataset.favorite !== "true")
                || (Boolean(continent) && item.dataset.continent !== continent);
  for (const button of $("continents").children as HTMLCollectionOf<HTMLElement>) {
    if ("random" in button.dataset) continue;      // a key, not a filter
    button.setAttribute("aria-pressed", String("favorites" in button.dataset
      ? favoritesOnly : button.dataset.continent === continent));
  }
  const empty = $("stations-empty");
  empty.hidden = [...$("stations").children as HTMLCollectionOf<HTMLElement>].some(item => !item.hidden);
  empty.textContent = emptyText();
}

/** Why the list shows no station. */
function emptyText() {
  if (!$("stations").children.length) return "No stations: they come from /etc/beo-sat-radio.toml.";
  const where = continent ? ` in ${continent}` : "";
  return `No favorites${where} yet: * at the end of a station's row makes it one.`;
}

function setFilters(next: {continent?: string; favoritesOnly?: boolean}) {
  if (next.continent !== undefined) continent = next.continent;
  if (next.favoritesOnly !== undefined) favoritesOnly = next.favoritesOnly;
  filtersToAddress();
  filterStations();
  $("stations").scrollTop = 0;
}

function markStations(preset: number | null, radio: boolean, typed: number | null) {
  const favorite = new Set(state!.stations.filter(s => s.favorite).map(s => s.preset));
  for (const star of $("stations").querySelectorAll<HTMLElement>(".fav")) {
    const on = favorite.has(Number(star.dataset.fav));
    star.setAttribute("aria-pressed", String(on));
    star.setAttribute("aria-label", on ? "Favorite (tap to remove)" : "Make a favorite");
    star.dataset.word = on ? "Unfavorite" : "Favorite";
    star.closest("li")!.dataset.favorite = String(on);
  }
  filterStations();                 // the favorites shown change with them
  for (const button of $("stations").querySelectorAll<HTMLElement>(".station")) {
    const selected = radio && Number(button.dataset.preset) === preset;
    const explored = explore?.preset === Number(button.dataset.preset);
    button.classList.toggle("selected", selected);
    button.classList.toggle("typed", Number(button.dataset.preset) === typed);
    button.classList.toggle("pointed", Number(button.dataset.preset) === pointedPreset);
    button.classList.toggle("explored", explored);
    button.classList.toggle("locked", explored && explore!.locked);
  }
}

// --- the station's info, in the globe's place --------------------------------------

/** A website as text: no scheme, no www., no trailing slash. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

let infoSignature = "";
function renderInfo(preset: number | null) {
  if (view !== "info") return;
  const station = state!.stations.find(s => s.preset === preset);
  const signature = JSON.stringify(station ?? null);
  if (signature === infoSignature) return;
  infoSignature = signature;
  $("info-body").scrollTop = 0;
  $("info-name").textContent = station ? `${pad(station.preset)}  ${station.name}` : "NO STATION";
  $("info-place").textContent = station ? [station.city, station.continent].filter(Boolean).join(" / ") : "";
  $("info-text").textContent = station?.description ?? "";
  const fav = $("info-fav");
  fav.hidden = !station;
  fav.dataset.fav = String(station?.preset ?? "");
  fav.setAttribute("aria-pressed", String(Boolean(station?.favorite)));
  fav.setAttribute("aria-label", station?.favorite ? "Favorite (tap to remove)" : "Make a favorite");
  fav.dataset.word = station?.favorite ? "Unfavorite" : "Favorite";
  const link = $<HTMLAnchorElement>("info-link");
  const website = station && /^https?:\/\//.test(station.website ?? "") ? station.website : "";
  link.hidden = !website;
  link.href = website || "#";
  link.textContent = website ? shortUrl(website) : "";
}

// --- what to show --------------------------------------------------------------------

/** The display's two lines and the tab title for the current state. */
function describe(preset: number | null, station: Station | undefined, radio: boolean) {
  const state = shown();
  let line1: string, line2: string, title = "OUVERTURE / N.RADIO";
  if (!state.service) {
    [line1, line2] = ["N.RADIO", "SERVICE OFF"];
  } else if (radio) {
    line1 = station ? `${pad(station.preset)} ${station.name}` : "N.RADIO";
    const city = station?.city || state.source;
    line2 = pending ? "TUNING..."
          : state.playing ? (station ? withoutStation(state.title, station.name) : state.title) || city
          : "STOP";
    if (station) title = state.playing && !pending && state.title ? withStation(state.title, station.name) : `${title} / ${station.name}`;
  } else if (state.airplay) {
    [line1, line2] = ["AIRPLAY", state.title || ""];
    title = state.title ? `${state.title} - AirPlay` : "AirPlay";
  } else {                          // idle: a station hovered (list, globe) by name
    const hovered = state.stations.find(s => s.preset === (hoveredPreset ?? pointedPreset));
    [line1, line2] = hovered ? [`${pad(hovered.preset)} ${hovered.name}`, hovered.city] : ["OUVERTURE/N.RADIO", ""];
  }
  if (state.muted) line2 = "MUTE";
  if (flash) line2 = flash.text;
  // VOLUME +/-, with the level where it is known (the browser build)
  if (flash?.volume && state.volume != null) line2 = `VOLUME ${pad(state.volume)}`;
  if (entry) [line1, line2] = describeEntry(entry);
  if (explore) [line1, line2] = describeExplore(explore);
  return {line1, line2, title};
}

/** The station's title (the show, the song) with its name: as it is when
 * it names the station; else after it, "FIP - Club Jazzafip", the title's
 * own symbol the separator when it starts with one ("FIP: news"), named
 * in it or not. */
function withStation(show: string, name: string) {
  show = show.trim();
  if (/^[\p{P}\p{S}]/u.test(show)) return `${name} ${show}`;   // the name always before a separator
  // the name as words of its own ("Jazzafip" is not FIP)
  if (new RegExp(`(^|[^\\p{L}\\p{N}])${asWords(name)}($|[^\\p{L}\\p{N}])`, "u").test(fold(show))) return show;
  return `${name} - ${show}`;
}

/** The station's title on the display, under its name: without the name
 * or the separators it starts with ("NTS 1 - Deep Medi": "Deep Medi"). */
function withoutStation(show: string, name: string) {
  const lead = new RegExp(`^(?:[\\p{P}\\p{S}\\s]+|${escapeRegExp(name)}(?![\\p{L}\\p{N}]))+`, "iu");
  return show.replace(lead, "").trim();
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
/** A station's name, folded (no case, no accents), for a pattern. */
function asWords(name: string) {
  return escapeRegExp(fold(name));
}
console.assert(withStation("NTS 1 - Deep Medi", "NTS 1") === "NTS 1 - Deep Medi"
  && withStation("Club Jazzafip", "FIP") === "FIP - Club Jazzafip"
  && withStation("| news", "FM4") === "FM4 | news"
  && withStation("- FM4 Morgen", "FM4") === "FM4 - FM4 Morgen", "withStation");
console.assert(withoutStation("NTS 1 - DEEP MEDI - 2026 Wrap", "NTS 1") === "DEEP MEDI - 2026 Wrap"
  && withoutStation("| news", "FM4") === "news"
  && withoutStation("- FM4 Morgen", "FM4") === "Morgen"
  && withoutStation("Club Jazzafip", "FIP") === "Club Jazzafip"
  && withoutStation("FIPSTER", "FIP") === "FIPSTER"
  && withoutStation("radio raheem: Ève", "Radio Raheem") === "Ève", "withoutStation");

/** The display's lines while a preset number is typed: the station it
 * names (on top, as every station), and the digits. */
function describeEntry({digits}: {digits: string}) {
  const station = shown().stations.find(s => s.preset === Number(digits));
  return [station ? `${pad(station.preset)} ${station.name}` : "NO STATION",
          `PRESET ${digits}${"-".repeat(ENTRY_DIGITS - digits.length)}`];
}

/** The display's lines while the globe is held on a station: its city, then locked. */
function describeExplore({preset, locked}: Explored) {
  const state = shown();
  const station = state.stations.find(s => s.preset === preset);
  const line1 = `${pad(preset)} ${station?.name ?? ""}`;
  if (state.playing && state.preset === preset && !pending) return [line1, "PLAYING"];
  if (locked) return [line1, "RELEASE TO PLAY"];
  return [line1, station?.city ?? ""];
}

// --- the phone's lock screen (the browser build: the page plays it) --------------

const MEDIA = import.meta.env.MODE !== "pi" && "mediaSession" in navigator;
let mediaShown: Station | undefined;
let mediaTitle = "";                // the station's title (the show, the song) in it
let mediaArt = false;               // the station's picture in it (none before the land)

/** The station on the lock screen (playing, tuning or stopped, to play
 * again from there): its title (the show, the song) over its name and city,
 * or those over the radio's name, and the globe turned to it; nothing when
 * the radio is off. */
function showMedia(station: Station | undefined, playing: boolean, show = "") {
  if (!MEDIA) return;
  navigator.mediaSession.playbackState = station ? (playing ? "playing" : "paused") : "none";
  if (station === mediaShown && show === mediaTitle && (mediaArt || !station)) return;
  mediaShown = station;
  mediaTitle = show;
  const src = station ? globe.artwork(station.preset) : "";
  mediaArt = Boolean(src);
  const name = station ? `${pad(station.preset)} ${station.name}${station.city ? ` / ${station.city}` : ""}` : "";
  navigator.mediaSession.metadata = station ? new MediaMetadata({
    title: show ? withStation(show, station.name) : name,
    artist: show ? name : "OUVERTURE / N.RADIO",
    artwork: src ? [{src, sizes: "1024x1024", type: "image/png"}] : [],
  }) : null;
}

// the lock screen's keys (and a headset's, the keyboard's media keys): the
// page's play and stop, the next and the previous station (not seeking: live)
if (MEDIA) {
  navigator.mediaSession.setActionHandler("play", () => send("go"));
  navigator.mediaSession.setActionHandler("pause", () => send("pause"));
  navigator.mediaSession.setActionHandler("stop", () => send("pause"));
  navigator.mediaSession.setActionHandler("nexttrack", () => send("next"));
  navigator.mediaSession.setActionHandler("previoustrack", () => send("prev"));
}

/** The state, once there is one (render returns before without it). */
const shown = () => state!;

/** Move an element by under a screen pixel so that its top left falls on
 * one: a canvas's dots on the screen's pixels (sharp, and the display's and
 * the globe's on one grid), wherever the layout above leaves it. */
function snapToPixels(el: HTMLElement) {
  const dpr = window.devicePixelRatio || 1;
  const box = el.getBoundingClientRect();
  const [x = 0, y = 0] = (el.style.translate || "0px").split(" ").map(parseFloat);
  const off = (v: number) => (Math.round(v * dpr) - v * dpr) / dpr;
  el.style.translate = `${x + off(box.left)}px ${y + off(box.top)}px`;
}

function render() {
  snapToPixels($("display"));
  snapToPixels($("globe"));
  if (!state) return;
  const now = Date.now();
  if (pending && (now > pending.until || (state.playing && state.preset === pending.preset)))
    pending = null;
  if (flash && now > flash.until) flash = null;
  if (entry && now > entry.until) entry = null;

  const preset = pending?.preset ?? state.preset;
  const station = state.stations.find(s => s.preset === preset);
  const radio = Boolean(state.on || state.playing || pending);
  const {line1, line2, title} = describe(preset, station, radio);
  showMedia(radio ? station : undefined, Boolean(state.playing || pending), state.playing && !pending ? state.title : "");   // not the last station's, tuning

  display.setLine(0, line1);
  display.setLine(1, line2);
  // what a key hovered does, in a word (its own, else its label, now: START,
  // then STOP): in the top right corner, the line below as it is
  display.setCorner(hoveredKey?.isConnected
    ? (hoveredKey.dataset.word ?? hoveredKey.getAttribute("aria-label") ?? hoveredKey.textContent ?? "").toUpperCase() : "");
  $("display-text").textContent = `${line1}. ${line2}`;
  if (document.title !== title) document.title = title;

  const song = currentSong();
  $("note").setAttribute("aria-pressed", String(Boolean(song && notedNote(song))));

  const mute = $("mute");
  mute.setAttribute("aria-pressed", String(Boolean(state.muted)));

  // one key: pause while playing or tuning, else play
  const playing = Boolean(state.playing || pending);
  const playpause = $("playpause");
  playpause.dataset.cmd = playing ? "pause" : "go";
  playpause.textContent = playing ? "STOP" : "START";
  playpause.setAttribute("aria-label", playing ? "Stop" : "Start");

  // the head's red dot blinks while something plays: the radio or AirPlay
  const head = document.querySelector(".head")!;
  head.classList.toggle("playing", Boolean(state.playing || state.airplay));
  // on the clock the globe's red dot blinks by (performance.now()), in unison
  for (const blink of head.getAnimations({subtree: true})) blink.startTime = 0;

  // a station typed is shown as one hovered: lit in the list, on the globe, in the info
  const typed = typedPreset();
  renderStationList(state.stations);
  markStations(preset, radio, typed);
  if (typed !== shownTyped) {
    shownTyped = typed;
    if (typed != null)
      document.querySelector(`.station[data-preset="${typed}"]`)?.scrollIntoView({block: "nearest"});
  }
  globe.setStations(state.stations);
  globe.setActive(radio ? preset : null);
  globe.setPlaying(Boolean(state.playing));
  globe.setChosen(!noneChosen());
  globe.hover(typed ?? hoveredPreset);
  renderInfo(typed ?? hoveredPreset ?? pointedPreset ?? preset);
}

/** The station the number typed names, or null. */
function typedPreset() {
  const preset = entry ? Number(entry.digits) : null;
  return shown().stations.some(s => s.preset === preset) ? preset : null;
}
let shownTyped: number | null = null;
let beo4Note: number | null = null;                // the state's beo4note.n last seen

async function onState(next: State) {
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
  state = {...next, stations};
  if (state.notes !== notesRev) loadNotes(state.notes);
  // the Beo4's note key (GREEN): its outcome on the display, not one from before the page
  const beo4 = state.beo4note?.n ?? 0;
  if (beo4Note !== null && beo4 !== beo4Note && state.beo4note?.text)
    flash = {text: state.beo4note.text, until: Date.now() + FLASH_MS};
  beo4Note = beo4;
  render();
}

// --- the page as high as what is visible -------------------------------------------
// vh/dvh do not match it everywhere (a phone's address bar), so the list
// would not end at the screen's bottom. Not while a field is typed in: a
// phone's keyboard would squeeze the whole page into what it leaves; the
// page stays, the browser scrolls the field into view, and back after.

const typing = () => document.activeElement?.matches("input, textarea") ?? false;

function fitHeight() {
  if (typing()) return;
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);   // scrolled for the keyboard
  const height = window.visualViewport?.height ?? window.innerHeight;
  document.body.style.height = `${Math.round(height)}px`;
  document.documentElement.style.setProperty("--screen-h", `${Math.round(height)}px`);
}

// --- the text's dots on whole screen pixels ----------------------------------------
// The text font's dot is 1/8 em: about 1.5 CSS px, rounded to screen pixels,
// so the dots stay sharp squares (2 px on a plain screen, 1.5 on a 2x one).

function fitText() {
  document.documentElement.style.setProperty("--dot", `${textDot()}px`);
}

// --- the globe, turned by hand ------------------------------------------------------

globe.onExplore = (e, held) => {
  const moved = e && e.preset !== explore?.preset;
  // a station chosen plays on while the globe is turned (held there till
  // locked and let go, another is chosen: onRelease)
  if (held && previewing != null) previewWasOn = false;   // turned off a preview by hand: standby, not back as it was
  explore = e;
  preview(e?.preset ?? null);         // played while none is chosen, as the mouse's
  render();
  if (e && moved)                        // the station explored into view in the list
    document.querySelector(`.station[data-preset="${e.preset}"]`)
      ?.scrollIntoView({block: "nearest"});
};

// the mouse on the globe points at a station: shown as hovered (lit in the
// list, brought into view there, in the info); the globe turns on. Played
// while none is chosen (a click chooses it), until the mouse leaves it.
globe.onPoint = preset => {
  if (preset != null && preset !== pointedPreset) blip();
  pointedPreset = preset;
  preview(preset);
  render();
  if (preset != null)
    document.querySelector(`.station[data-preset="${preset}"]`)
      ?.scrollIntoView({block: "nearest"});
};

globe.onChoose = preset => {      // unless it plays or tunes already (previewed: chosen now)
  click();
  clearTimeout(previewTimer);
  previewing = null;
  if ((pending?.preset ?? (state?.playing ? state.preset : null)) !== preset) choose(preset);
  render();
};

// a finger let go on the globe: the station playing as explored there is
// chosen; another, when held there till locked
globe.onRelease = (preset, locked) => {
  if (preset === previewing || locked) globe.onChoose?.(preset);
};

const PREVIEW_MS = 100;             // the mouse on a city this long: it plays (not every city brushed past)
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewWasOn = false;           // the radio before the preview: back to it after
/** None chosen: nothing plays or tunes, or only a preview. */
const noneChosen = () => previewing != null || !(state?.playing || pending);

/** The station pointed at plays while none is chosen; pointed at none, the
 * radio goes back to how it was. Only after a click or key on the page:
 * browsers play nothing before. */
function preview(preset: number | null) {
  clearTimeout(previewTimer);
  if (!noneChosen() || navigator.userActivation?.hasBeenActive === false) return;
  if (preset == null) {
    if (previewing == null) return;
    previewing = null;
    pending = null;
    send(previewWasOn ? "pause" : "standby");
    return;
  }
  previewTimer = setTimeout(() => {
    if (!noneChosen() || previewing === preset) return;
    if (previewing == null) previewWasOn = Boolean(state?.on);
    choose(preset);
    previewing = preset;
    render();
  }, PREVIEW_MS);
}

// --- wiring --------------------------------------------------------------------------

document.addEventListener("click", event => {
  const button = (event.target as Element).closest<HTMLElement>("button[data-cmd], button[data-preset]");
  if (!button) return;
  press(button);
  if (button.dataset.preset) onStation(button);
  else onKey(button);
  render();
});

// --- the keyboard: a preset number, as on the Beo4 ------------------------------------
// Digits (two at most) show on the display; Enter plays that station,
// Backspace takes the last digit back, Escape forgets them.
// Up and down step through the list (the stations shown): the station
// focused is lit, on the globe and in the info as if hovered; Enter plays it
// (the key's own click), Escape leaves the list.

/** Focus the station before (-1) or after (+1) the one focused; from outside
 * the list, the one playing or else the first. */
function stepList(step: number) {
  const buttons = [...$("stations").querySelectorAll<HTMLElement>("li:not([hidden]) .station")];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  let next;
  if (at >= 0) next = buttons[Math.min(buttons.length - 1, Math.max(0, at + step))];
  else next = buttons.find(b => b.classList.contains("selected")) ?? buttons[0];
  next.focus({preventScroll: true});
  next.scrollIntoView({block: "nearest"});
}

document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || !state) return;
  if ((event.target as Element).closest?.("input, textarea")) return;   // a note being typed
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    entry = null;
    stepList(event.key === "ArrowUp" ? -1 : 1);
    event.preventDefault();
    render();
    return;
  }
  const focused = document.activeElement as HTMLElement | null;
  if (event.key === "Escape" && !entry && focused?.classList.contains("station")) {
    focused.blur();
    return;
  }
  const digits = entry?.digits ?? "";
  if (/^[0-9]$/.test(event.key)) {
    if (digits.length < ENTRY_DIGITS) entry = {digits: digits + event.key, until: Date.now() + ENTRY_MS};
  } else if (!entry) {
    return;                         // Enter and the rest as ever (a focused key)
  } else if (event.key === "Enter") {
    const preset = Number(digits);
    entry = null;
    if (state.stations.some(s => s.preset === preset)) choose(preset);
    else showMessage(`no station ${digits}`);
  } else if (event.key === "Backspace") {
    entry = digits.length > 1 ? {digits: digits.slice(0, -1), until: Date.now() + ENTRY_MS} : null;
  } else if (event.key === "Escape") {
    entry = null;
  } else {
    return;
  }
  event.preventDefault();
  render();
});

// --- note: the song playing --------------------------------------------------

/** The song playing as the display shows it: {title, station, preset}, or
 * null (tuning, nothing playing). A station that sends no title: title ""
 * (the Pi identifies it from the stream, with Shazam). */
function currentSong(): Song | null {
  if (!state || pending) return null;
  if (state.playing) {
    const preset = state.preset;
    const station = state.stations.find(s => s.preset === preset);
    return {title: state.title || "", station: station?.name ?? "", preset: state.preset};
  }
  if (state.airplay && state.title) return {title: state.title, station: "AirPlay"};
  return null;
}

/** A station's title that names a song ("Artist - Title"), not a show: as
 * looks_like_song in beo-radio-web. */
const looksLikeSong = (title: string | undefined) => /\S \s*[-\u2013\u2014] \s*\S/.test(title || "");

/** The note of the song playing, or undefined, as find_noted in
 * beo-radio-web: a song's title, a note heard with it or found as it; a
 * show's title or none, only the note being identified there (the next
 * song in the show is a song of its own). */
const notedNote = (song: Song) => notes.find(n => {
  if (n.station !== song.station) return false;
  const heard = n.heard ?? n.title ?? "";
  if (!looksLikeSong(song.title)) return n.status === "identifying" && heard === song.title;
  return [heard, n.title, n.identified].includes(song.title);
});

function flashText(text: string) {
  flash = {text, until: Date.now() + FLASH_MS};
  render();
}

/** Note the song playing (its title, station and time), or, noted
 * already, no longer. */
async function toggleNote() {
  const song = currentSong();
  if (!song) return showMessage("nothing playing to note");
  const noted = notedNote(song);
  flashText(noted ? "NOTE REMOVED" : looksLikeSong(song.title) ? "NOTED" : "IDENTIFYING...");
  if (noted) removeNote(noted.id);
  else setNotes(await changeNotes({add: song}));
}

$("note").addEventListener("click", event => {
  press(event.currentTarget as HTMLElement);
  toggleNote();
});

// --- notes: the songs noted, in the globe's place ------------------------------------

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
  if (!list) return showMessage("notes not saved");
  // a song identified since, Shazam's title not the station's: on the
  // display for a while
  const found = list.find(n => !n.status && notes.some(o => o.id === n.id && o.status === "identifying")
                               && (n.identified || n.title !== n.heard));
  if (found) flash = {text: found.identified || found.title, until: Date.now() + FOUND_MS};
  notes = list.filter(n => !removing.has(n.id));   // a list from before a removal
  renderNotes();
  render();
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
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
  const template = $<HTMLTemplateElement>("note-template");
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
      const preset = state?.stations.find(s => s.name === n.station)?.preset;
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

function fold(text: string | undefined) {   // hoisted: withStation's check runs before here
  return (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function noteSearchText(n: Note) {
  const t = new Date(n.time);
  const date = isNaN(t.getTime()) ? "" : `${t.getDate()} ${MONTHS[t.getMonth()]} ${t.getFullYear()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  return fold([n.title, n.heard, n.identified, n.show, n.station, n.note, date, (n.time || "").slice(0, 10)].join("\n"));
}

/** Show the notes that match the search; a line when none does. */
function filterNotes() {
  const words = fold(input("notes-search").value).split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const item of $("notes-list").children as HTMLCollectionOf<HTMLElement>) {
    if (item.classList.contains("notes-empty")) continue;
    item.hidden = !words.every(w => item.dataset.search!.includes(w));
    if (!item.hidden) shown++;
  }
  const empty = $("notes-list").querySelector<HTMLElement>(".notes-empty");
  if (empty) empty.hidden = shown > 0;
}

$("notes-search").addEventListener("input", () => {
  filterNotes();
  $("notes-list").scrollTop = 0;
});
input("notes-search").addEventListener("keydown", event => {
  const field = event.target as HTMLInputElement;
  if (event.key === "Escape" && field.value) {   // clear, then leave
    field.value = "";
    filterNotes();
    event.preventDefault();
  } else if (event.key === "Enter" || event.key === "Escape") {
    field.blur();
  }
});

// the station of a note: plays it; its song: in the streaming service,
// the first one chosen from now on
$("notes-list").addEventListener("click", event => {
  const chosen = (event.target as Element).closest<HTMLElement>("a[data-service]");
  if (chosen && !service) {
    service = chosen.dataset.service!;
    localStorage.setItem(SERVICE_KEY, service);
    setTimeout(renderNotes);        // after the click: the link opens first
  }
  const music = (event.target as Element).closest<HTMLAnchorElement>("a[data-music]");
  if (music) {
    event.preventDefault();
    openSong(music.dataset.music!, music.href);
    return;
  }
  const link = (event.target as Element).closest<HTMLElement>("a[data-play]");
  if (!link) return;
  event.preventDefault();
  choose(Number(link.dataset.play));
  render();
});

// remove: at once on the page, then on the Pi; back if the Pi failed
const removing = new Set<string>();         // ids removed here, the Pi not done yet
async function removeNote(id: string) {
  removing.add(id);
  setNotes(notes);                  // without it (setNotes leaves out removing)
  const list = await changeNotes({remove: id});
  removing.delete(id);
  if (list) setNotes(list);
  else {
    showMessage("not removed");
    loadNotes(null);
  }
}

$("notes-list").addEventListener("click", event => {
  const button = (event.target as Element).closest<HTMLElement>(".note-del");
  const id = button?.closest("li")?.dataset.id;
  if (!button || !id) return;
  press(button);
  removeNote(id);
});

// a note's text, or its title (the browser build): kept when left or on Enter
const EDIT_TITLES = import.meta.env.MODE !== "pi";   // beo-radio-web edits only the note
const fieldOf = (field: HTMLInputElement) => field.classList.contains("note-name") ? "title" : "note";
// a note's text, never typed: the show (when the station's title was its
// name), as on the display (no station's name before it); emptied, it stays empty
const noteText = (n: Note, key: "title" | "note") =>
  (key === "title" ? n.title : n.note ?? (n.show && withoutStation(n.show, n.station))) || "";
$("notes-list").addEventListener("change", event => {
  const field = event.target as HTMLInputElement;
  const id = field.closest("li")?.dataset.id;
  const note = notes.find(n => n.id === id);
  const key = fieldOf(field);
  const value = field.value.replace(/\s*\n\s*/g, " ");   // a note is one line, wrapped (pasted lines joined)
  if (!id || !note || value.trim() === noteText(note, key)) return;
  changeNotes(key === "title" ? {edit: id, title: value} : {edit: id, note: value}).then(setNotes);
});
$("notes-list").addEventListener("keydown", event => {
  const field = event.target as HTMLInputElement;
  if (event.key === "Enter" || event.key === "Escape") {
    event.preventDefault();         // no new line in a note
    if (event.key === "Escape") {
      const note = notes.find(n => n.id === field.closest("li")?.dataset.id);
      field.value = note ? noteText(note, fieldOf(field)) : "";
    }
    field.blur();
  }
});
$("notes-list").addEventListener("focusout", () => setTimeout(renderNotes));

/** The notes' fields as high as their text, where the browser does not
 * size them itself (field-sizing); only while shown (no height hidden). */
const SIZED = CSS.supports("field-sizing", "content");
function fitNotes(field?: HTMLTextAreaElement) {
  if (SIZED) return;
  for (const t of field ? [field] : $("notes-list").querySelectorAll<HTMLTextAreaElement>("textarea")) {
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }
}
$("notes-list").addEventListener("input", event => {
  if (event.target instanceof HTMLTextAreaElement) fitNotes(event.target);
});

// --- favorites: the star on a row, and the FAVORITE key in the info ---------------

/** Make a station a favorite, or no longer; shown at once, kept on the Pi. */
function toggleFavorite(preset: number) {
  const station = state?.stations.find(s => s.preset === preset);
  if (!station) return;
  station.favorite = !station.favorite;
  send(`${station.favorite ? "favorite" : "unfavorite"} ${preset}`);
  render();
}

document.addEventListener("click", event => {
  const button = (event.target as Element).closest<HTMLElement>("button[data-fav]");
  if (!button || !button.dataset.fav) return;
  press(button);
  toggleFavorite(Number(button.dataset.fav));
});

$("continents").addEventListener("click", event => {
  const button = (event.target as Element).closest("button");
  if (!button) return;
  press(button);
  if ("favorites" in button.dataset) return setFilters({favoritesOnly: !favoritesOnly});
  if ("random" in button.dataset) return playRandom();
  // the continent shown, pressed again: back to all
  const name = button.dataset.continent ?? "";
  setFilters({continent: name === continent ? "" : name});
});

document.querySelector(".views")!.addEventListener("click", event => {
  const button = (event.target as Element).closest<HTMLElement>("button[data-view]");
  if (!button) return;
  press(button);
  setView(button.dataset.view!);
});

/** Show a view and put it in the address (no history entry: Back leaves the page). */
function setView(name: string) {
  view = name;
  if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
  showView();
  if (view === "notes") fitNotes();
  render();
}

/** The view shown: the root's data-view (style.css), its key pressed. */
function showView() {
  document.documentElement.dataset.view = view;
  for (const button of document.querySelectorAll<HTMLElement>(".views button"))
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
}

window.addEventListener("hashchange", () => setView(viewFromHash()));

const list = $("stations");
const hovered = (event: Event) => (event.target as Element).closest<HTMLElement>(".station")?.dataset.preset;
function hover(preset: number | null) {            // on the globe, and in the info (render)
  hoveredPreset = preset;
  render();
}
list.addEventListener("mouseover", event => {
  const preset = hovered(event);
  if (preset) hover(Number(preset));
});
list.addEventListener("focusin", event => {
  const preset = hovered(event);
  if (preset) hover(Number(preset));
});
list.addEventListener("mouseleave", () => hover(null));
// a mouse on a station plays it while none is chosen, as on the globe
list.addEventListener("pointerover", event => {
  const preset = hovered(event);
  if (event.pointerType === "mouse" && preset) preview(Number(preset));
});
list.addEventListener("pointerleave", event => {
  if (event.pointerType === "mouse") preview(null);
});

// the mouse near the list's top or bottom edge scrolls it that way, faster
// nearer the edge (a mouse only: a finger scrolls the list itself)
let edgeSpeed = 0, edgeLast = 0;
function edgeScroll(now: number) {
  if (!edgeSpeed) return;
  const dt = Math.min(0.1, (now - edgeLast) / 1000);
  edgeLast = now;
  list.scrollTop += edgeSpeed * dt;
  requestAnimationFrame(edgeScroll);
}
list.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse") return;
  const box = list.getBoundingClientRect();
  const top = event.clientY - box.top, bottom = box.bottom - event.clientY;
  const speed = top < EDGE_PX && list.scrollTop > 0 ? -EDGE_SPEED * (1 - top / EDGE_PX)
              : bottom < EDGE_PX ? EDGE_SPEED * (1 - bottom / EDGE_PX) : 0;
  if (speed && !edgeSpeed) {
    edgeLast = performance.now();
    requestAnimationFrame(edgeScroll);
  }
  edgeSpeed = speed;
});
list.addEventListener("pointerleave", () => { edgeSpeed = 0; });
list.addEventListener("focusout", () => hover(null));

window.visualViewport?.addEventListener("resize", fitHeight);
// the keyboard gone: the page as high as the screen again (when the
// browser sends no resize after it)
document.addEventListener("focusout", () => setTimeout(fitHeight, 300));
window.addEventListener("orientationchange", () => setTimeout(fitHeight, 300));
// the page at its top, always (a phone's runs on below the screen): not
// where it was left on a reload, nor scrolled by Safari (a field typed in
// may be scrolled to for the keyboard)
history.scrollRestoration = "manual";
window.addEventListener("scroll", () => {
  if (!typing() && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
});
window.addEventListener("resize", () => { fitHeight(); fitText(); display.resize(); spreadKeys(); render(); });
document.fonts.ready.then(spreadKeys);   // measured in the font's characters
document.addEventListener("visibilitychange", () => { if (!document.hidden) watch.reconnect(); });


const standbyKey = document.querySelector<HTMLElement>('[data-cmd="standby"]')!;
standbyKey.textContent = STANDBY;
standbyKey.ariaLabel = STANDBY[0] + STANDBY.slice(1).toLowerCase();
installCaret();
installHoverSound();
fitHeight();
fitText();
display.resize();
spreadKeys();
showView();
const watch = watchState(onState, () => showMessage("no connection"));
setInterval(render, RENDER_MS);

// The Ouverture radio page: watches the state (a WebSocket), shows it on the dot-matrix
// display, the station list, the tab title and the globe; sends the keys.

import {watchState, sendCommand, fetchStations, fetchNotes, changeNotes} from "./api.js";
import {DotMatrix} from "./matrix.js";
import {Globe} from "./globe.js";
import {installCaret} from "./caret.js";
import {installHoverSound, blip, click} from "./sound.js";

const RENDER_MS = 500;              // pending and messages expire on their own
const TUNING_MS = 10000;            // "tuning" until the station plays, at most
const FLASH_MS = 1500;              // VOLUME +/-, STANDBY, NOTED on the display
const MESSAGE_MS = 3000;
const FOUND_MS = 8000;              // a song identified: its title on the display
const PRESS_MS = 120;
const FLASH = {voldown: "VOLUME -", volup: "VOLUME +", standby: "STANDBY"};
const ENTRY_MS = 5000;              // a preset number typed, without Enter, this long
const ENTRY_DIGITS = 2;
const EDGE_PX = 40;                 // the mouse this near the list's top or bottom scrolls it
const EDGE_SPEED = 500;             // px a second at the very edge

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");

const css = getComputedStyle(document.documentElement);
const color = name => css.getPropertyValue(name).trim();

const display = new DotMatrix($("display"), {on: color("--lcd"), off: color("--lcd-off")});
const globe = createGlobe();

let state = null;                   // the last state, with the stations (/api/stations)
let stations = null;                // the station list, fetched when the state's "stations" changes
let stationsRev = null;
let latest = null;                  // the last state from the Pi, maybe waiting for the stations
let pending = null;                 // {preset, until}: a station asked for
let flash = null;                   // {text, until}: a key's feedback
let explore = null;                 // {preset, locked}: the globe held on a station
let entry = null;                   // {digits, until}: a preset number being typed
let hoveredPreset = null;           // the station hovered or focused in the list
let pointedPreset = null;           // the station the mouse points at on the globe
// below the list: globe, info or notes; in the address as #globe,
// #info, #notes (a link or a reload opens the same)
const VIEWS = ["globe", "info", "notes"];
const viewFromHash = () => VIEWS.find(v => location.hash === `#${v}`) ?? "globe";
let view = viewFromHash();
let notes = [];                     // the songs noted, newest first (/api/notes)
let notesRev = null;                // the state's "notes" when they were fetched

// the list's filters, each on its own, together (the favorites of one
// continent): a continent ("" for all) and the favorites only; in the
// address as ?continent=eu (the key's label) and ?fav=1, none for all
const CONTINENTS = [["Europe", "EU"], ["North America", "NA"], ["South America", "SA"],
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

function createGlobe() {
  try {
    return new Globe($("globe"), {
      colors: {on: color("--lcd"), off: color("--lcd-off"), selected: color("--sel")},
      pitch: () => display.pitch,
    });
  } catch (error) {                 // the page works without it
    console.error("globe:", error);
    $("globe").hidden = true;
    return {setStations() {}, setActive() {}, hover() {}};
  }
}

// --- messages and commands ---------------------------------------------------------

let messageTimer;
function showMessage(text) {
  $("message").textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $("message").textContent = ""; }, MESSAGE_MS);
}

async function send(cmd) {
  const result = await sendCommand(cmd);
  if (result === "busy") showMessage("busy");
  else if (result === "failed") showMessage("not sent");
}

function press(button) {
  button.classList.add("pressed");
  setTimeout(() => button.classList.remove("pressed"), PRESS_MS);
}

function onKey(button) {
  const cmd = button.dataset.cmd;
  if (FLASH[cmd]) flash = {text: FLASH[cmd], until: Date.now() + FLASH_MS};
  send(cmd);
}

function onStation(button) {
  choose(Number(button.dataset.preset));
}

/** Tune to a station. */
function choose(preset) {
  pending = {preset, until: Date.now() + TUNING_MS};
  flash = null;
  send(`play ${preset}`);
}

/** Tune to a random station of those the list shows (the filters let
 * through), not the one playing or tuning, unless it is the only one. */
function playRandom() {
  const current = pending?.preset ?? (state?.playing ? state.preset : null);
  const shown = [...$("stations").children].filter(item => !item.hidden)
    .map(item => item.querySelector("button[data-preset]"));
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
function renderStationList(stations) {
  // favorites change on the rows (markStations), not by building them anew
  const signature = JSON.stringify(stations.map(({favorite, ...s}) => s));
  if (signature === listSignature) return;
  listSignature = signature;
  const template = $("station-template");
  $("stations").replaceChildren(...stations.map(s => {
    const item = template.content.firstElementChild.cloneNode(true);
    const button = item.querySelector(".station");
    button.dataset.preset = s.preset;
    button.querySelector(".name").textContent = `${pad(s.preset)}  ${s.name}`;
    button.querySelector(".city").textContent = s.city || "";
    item.dataset.continent = s.continent || "";
    item.querySelector(".fav").dataset.fav = s.preset;
    return item;
  }));
  renderContinents(stations);
}

/** The filter keys: all, then the continents with stations, in CONTINENTS'
 * order (when there are two or more), then ? for a random station of
 * those shown, and * for the favorites. */
function renderContinents(stations) {
  const present = new Set(stations.map(s => s.continent).filter(Boolean));
  const keys = CONTINENTS.filter(([name]) => present.has(name));
  if (keys.length < 2 || !present.has(continent)) continent = "";   // no key to undo it
  const key = (data, label, title) => {
    const button = document.createElement("button");
    button.type = "button";
    Object.assign(button.dataset, data);
    button.textContent = label;
    button.setAttribute("aria-label", title);
    return button;
  };
  $("continents").replaceChildren(...(keys.length < 2 ? [] : [
    key({continent: ""}, "ALL", "All continents"),
    ...keys.map(([name, label]) => key({continent: name}, label, name)),
  ]), key({random: ""}, "?", "A random station"),
      key({favorites: ""}, "*", "Favorites only"));
  filterStations();
}

/** Show the stations the filters let through; light their keys. */
function filterStations() {
  for (const item of $("stations").children)
    item.hidden = (favoritesOnly && item.dataset.favorite !== "true")
                || (Boolean(continent) && item.dataset.continent !== continent);
  for (const button of $("continents").children) {
    if ("random" in button.dataset) continue;      // a key, not a filter
    button.setAttribute("aria-pressed", String("favorites" in button.dataset
      ? favoritesOnly : button.dataset.continent === continent));
  }
  const empty = $("stations-empty");
  empty.hidden = [...$("stations").children].some(item => !item.hidden);
  empty.textContent = emptyText();
}

/** Why the list shows no station. */
function emptyText() {
  if (!$("stations").children.length) return "No stations: they come from /etc/beo-sat-radio.toml.";
  const where = continent ? ` in ${continent}` : "";
  return `No favorites${where} yet: * at the end of a station's row makes it one.`;
}

function setFilters(next) {
  if ("continent" in next) continent = next.continent;
  if ("favoritesOnly" in next) favoritesOnly = next.favoritesOnly;
  filtersToAddress();
  filterStations();
  $("stations").scrollTop = 0;
}

function markStations(preset, radio, typed) {
  const favorite = new Set(state.stations.filter(s => s.favorite).map(s => s.preset));
  for (const star of $("stations").querySelectorAll(".fav")) {
    const on = favorite.has(Number(star.dataset.fav));
    star.setAttribute("aria-pressed", String(on));
    star.setAttribute("aria-label", on ? "Favorite (tap to remove)" : "Make a favorite");
    star.closest("li").dataset.favorite = String(on);
  }
  filterStations();                 // the favorites shown change with them
  for (const button of $("stations").querySelectorAll(".station")) {
    const selected = radio && Number(button.dataset.preset) === preset;
    const explored = explore?.preset === Number(button.dataset.preset);
    button.classList.toggle("selected", selected);
    button.classList.toggle("typed", Number(button.dataset.preset) === typed);
    button.classList.toggle("pointed", Number(button.dataset.preset) === pointedPreset);
    button.classList.toggle("explored", explored);
    button.classList.toggle("locked", explored && explore.locked);
  }
}

// --- the station's info, in the globe's place --------------------------------------

/** A website as text: no scheme, no www., no trailing slash. */
const shortUrl = url => url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

let infoSignature = "";
function renderInfo(preset) {
  if (view !== "info") return;
  const station = state.stations.find(s => s.preset === preset);
  const signature = JSON.stringify(station ?? null);
  if (signature === infoSignature) return;
  infoSignature = signature;
  $("info-body").scrollTop = 0;
  $("info-name").textContent = station ? `${pad(station.preset)}  ${station.name}` : "NO STATION";
  $("info-place").textContent = station ? [station.city, station.continent].filter(Boolean).join(" / ") : "";
  $("info-text").textContent = station?.description ?? "";
  const fav = $("info-fav");
  fav.hidden = !station;
  fav.dataset.fav = station?.preset ?? "";
  fav.setAttribute("aria-pressed", String(Boolean(station?.favorite)));
  fav.setAttribute("aria-label", station?.favorite ? "Favorite (tap to remove)" : "Make a favorite");
  const link = $("info-link");
  const website = /^https?:\/\//.test(station?.website ?? "") ? station.website : "";
  link.hidden = !website;
  link.href = website || "#";
  link.textContent = website ? shortUrl(website) : "";
}

// --- what to show --------------------------------------------------------------------

/** The display's two lines and the tab title for the current state. */
function describe(preset, station, radio) {
  let line1, line2, title = "Ouverture Radio";
  if (!state.service) {
    [line1, line2] = ["N.RADIO", "SERVICE OFF"];
  } else if (radio) {
    line1 = station ? `${pad(preset)} ${station.name}` : "N.RADIO";
    const city = station?.city || state.source;
    line2 = pending ? `TUNING... ${station?.city || ""}`
          : state.playing ? state.title || city
          : "STOP";
    if (station)                    // title first: a narrow tab still shows it
      title = pending ? `${station.name} - tuning`
            : state.playing ? (state.title ? `${state.title} - ${station.name}` : station.name)
            : `${station.name} - stop`;
  } else if (state.airplay) {
    [line1, line2] = ["AIRPLAY", state.title || ""];
    title = state.title ? `${state.title} - AirPlay` : "AirPlay";
  } else {
    [line1, line2] = ["N.RADIO", `-- ${station ? pad(preset) : ""}`];
  }
  if (state.muted) line2 = "MUTE";
  if (flash) line2 = flash.text;
  if (entry) [line1, line2] = describeEntry(entry);
  if (explore) [line1, line2] = describeExplore(explore);
  return {line1, line2, title};
}

/** The display's lines while a preset number is typed: the digits, and the
 * station it names. */
function describeEntry({digits}) {
  const station = state.stations.find(s => s.preset === Number(digits));
  return [`PRESET ${digits}${"-".repeat(ENTRY_DIGITS - digits.length)}`,
          station ? station.name : "NO STATION"];
}

/** The display's lines while the globe is held on a station: its city, then locked. */
function describeExplore({preset, locked}) {
  const station = state.stations.find(s => s.preset === preset);
  const line1 = `${pad(preset)} ${station?.name ?? ""}`;
  if (state.playing && state.preset === preset && !pending) return [line1, "PLAYING"];
  if (locked) return [line1, "RELEASE TO PLAY"];
  return [line1, station?.city ?? ""];
}

function render() {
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

  display.setLine(0, line1);
  display.setLine(1, line2);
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
  document.querySelector(".head").classList.toggle("playing", Boolean(state.playing || state.airplay));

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
  globe.hover(typed ?? hoveredPreset);
  renderInfo(typed ?? hoveredPreset ?? pointedPreset ?? preset);
}

/** The station the number typed names, or null. */
function typedPreset() {
  const preset = entry ? Number(entry.digits) : null;
  return state.stations.some(s => s.preset === preset) ? preset : null;
}
let shownTyped = null;
let beo4Note = null;                // the state's beo4note.n last seen

async function onState(next) {
  latest = next;
  if (next.stations !== stationsRev) {
    try {
      stations = await fetchStations();
      stationsRev = next.stations;
    } catch {
      if (!stations) return showMessage("no connection");   // again with the next state
    }
    if (latest !== next) return;    // a newer state came meanwhile
  }
  state = {...next, stations};
  if (state.notes !== notesRev) loadNotes(state.notes);
  // the Beo4's note key (GREEN): its outcome on the display, not one from before the page
  const beo4 = state.beo4note?.n ?? 0;
  if (beo4Note !== null && beo4 !== beo4Note && state.beo4note.text)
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
  const dpr = window.devicePixelRatio || 1;
  const dot = Math.max(1, Math.round(1.5 * dpr)) / dpr;
  document.documentElement.style.setProperty("--dot", `${dot}px`);
}

// --- the globe, turned by hand ------------------------------------------------------

globe.onExplore = e => {
  const moved = e && e.preset !== explore?.preset;
  explore = e;
  render();
  if (moved)                        // the station explored into view in the list
    document.querySelector(`.station[data-preset="${e.preset}"]`)
      ?.scrollIntoView({block: "nearest"});
};

// the mouse on the globe points at a station: shown as hovered (lit in the
// list, brought into view there, in the info), not played; the globe turns on
globe.onPoint = preset => {
  if (preset != null && preset !== pointedPreset) blip();
  pointedPreset = preset;
  render();
  if (preset != null)
    document.querySelector(`.station[data-preset="${preset}"]`)
      ?.scrollIntoView({block: "nearest"});
};

globe.onChoose = preset => {      // unless it plays already
  click();
  if (!(state?.playing && state.preset === preset && !pending)) choose(preset);
  render();
};

// --- wiring --------------------------------------------------------------------------

document.addEventListener("click", event => {
  const button = event.target.closest("button[data-cmd], button[data-preset]");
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
function stepList(step) {
  const buttons = [...$("stations").querySelectorAll("li:not([hidden]) .station")];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement);
  let next;
  if (at >= 0) next = buttons[Math.min(buttons.length - 1, Math.max(0, at + step))];
  else next = buttons.find(b => b.classList.contains("selected")) ?? buttons[0];
  next.focus({preventScroll: true});
  next.scrollIntoView({block: "nearest"});
}

document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || !state) return;
  if (event.target.closest?.("input, textarea")) return;   // a note being typed
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    entry = null;
    stepList(event.key === "ArrowUp" ? -1 : 1);
    event.preventDefault();
    render();
    return;
  }
  if (event.key === "Escape" && !entry && document.activeElement?.classList.contains("station")) {
    document.activeElement.blur();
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
function currentSong() {
  if (!state || pending) return null;
  if (state.playing) {
    const station = state.stations.find(s => s.preset === state.preset);
    return {title: state.title || "", station: station?.name ?? "", preset: state.preset};
  }
  if (state.airplay && state.title) return {title: state.title, station: "AirPlay"};
  return null;
}

/** A station's title that names a song ("Artist - Title"), not a show: as
 * looks_like_song in beo-radio-web. */
const looksLikeSong = title => /\S \s*[-\u2013\u2014] \s*\S/.test(title || "");

/** The note of the song playing, or undefined, as find_noted in
 * beo-radio-web: a song's title, a note heard with it or found as it; a
 * show's title or none, only the note being identified there (the next
 * song in the show is a song of its own). */
const notedNote = song => notes.find(n => {
  if (n.station !== song.station) return false;
  const heard = n.heard ?? n.title ?? "";
  if (!looksLikeSong(song.title)) return n.status === "identifying" && heard === song.title;
  return [heard, n.title, n.identified].includes(song.title);
});

function flashText(text) {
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
  press(event.currentTarget);
  toggleNote();
});

// --- notes: the songs noted, in the globe's place ------------------------------------

async function loadNotes(rev) {
  notesRev = rev;
  try {
    setNotes(await fetchNotes());
  } catch {
    notesRev = null;                // again with the next state
  }
}

/** The notes from the Pi (null: the change failed). */
function setNotes(list) {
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
function noteTime(iso) {
  const t = new Date(iso);
  if (isNaN(t)) return "";
  const year = t.getFullYear() !== new Date().getFullYear() ? ` ${t.getFullYear()}` : "";
  return `${t.getDate()} ${MONTHS[t.getMonth()]}${year} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

let notesSignature = "";
function renderNotes() {
  const list = $("notes-list");
  // not while a note is typed: the list again when it is left (focusout)
  if (list.contains(document.activeElement) && document.activeElement.matches("input")) return;
  const signature = JSON.stringify(notes);
  if (signature === notesSignature) return;
  notesSignature = signature;
  const template = $("note-template");
  list.replaceChildren(...notes.map(n => {
    const item = template.content.firstElementChild.cloneNode(true);
    item.dataset.id = n.id;
    item.dataset.search = noteSearchText(n);
    const name = item.querySelector(".note-name");
    name.textContent = n.title || (n.status === "identifying" ? "identifying..." : "not recognised");
    name.classList.toggle("untitled", !n.title);
    // Shazam's title, when it differs from the station's song title
    if (n.identified) {
      const alt = document.createElement("p");
      alt.className = "note-alt";
      alt.textContent = `shazam: ${n.identified}`;
      item.querySelector(".note-meta").before(alt);
    }
    // "18 dec 15:15 on FIP": the station plays when clicked, unless it is
    // no longer in the list or was AirPlay
    const meta = item.querySelector(".note-meta");
    meta.append(noteTime(n.time));
    if (n.station) {
      const preset = state?.stations.find(s => s.name === n.station)?.preset;
      const station = document.createElement(preset != null ? "a" : "span");
      station.className = "note-station";
      station.textContent = n.station;
      if (preset != null) {
        station.href = "#notes";
        station.dataset.play = preset;
        station.title = `Play ${n.station}`;
      }
      meta.append(" on ", station);
    }
    // the show, when the station's title was its name; still identifying
    if (n.show) meta.append(` / ${n.show}`);
    if (n.status === "identifying" && n.title) meta.append(" / identifying...");
    item.querySelector(".note-text").value = n.note || "";
    return item;
  }));
  const empty = document.createElement("li");
  empty.className = "notes-empty";
  empty.textContent = notes.length ? "No note matches." : "Press NOTE while a song plays to keep it here.";
  list.append(empty);
  filterNotes();
}

// --- the search, in the notes' first line ------------------------------------------
// Words typed, each somewhere in a note: its titles (the station's, Shazam's,
// the show), date ("18 dec", "2026-12-18", "15:15"), station or note. Case
// and accents do not count.

const fold = text => (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function noteSearchText(n) {
  const t = new Date(n.time);
  const date = isNaN(t) ? "" : `${t.getDate()} ${MONTHS[t.getMonth()]} ${t.getFullYear()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  return fold([n.title, n.heard, n.identified, n.show, n.station, n.note, date, (n.time || "").slice(0, 10)].join("\n"));
}

/** Show the notes that match the search; a line when none does. */
function filterNotes() {
  const words = fold($("notes-search").value).split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const item of $("notes-list").children) {
    if (item.classList.contains("notes-empty")) continue;
    item.hidden = !words.every(w => item.dataset.search.includes(w));
    if (!item.hidden) shown++;
  }
  const empty = $("notes-list").querySelector(".notes-empty");
  if (empty) empty.hidden = shown > 0;
}

$("notes-search").addEventListener("input", () => {
  filterNotes();
  $("notes-list").scrollTop = 0;
});
$("notes-search").addEventListener("keydown", event => {
  if (event.key === "Escape" && event.target.value) {   // clear, then leave
    event.target.value = "";
    filterNotes();
    event.preventDefault();
  } else if (event.key === "Enter" || event.key === "Escape") {
    event.target.blur();
  }
});

// the station of a note: plays it
$("notes-list").addEventListener("click", event => {
  const link = event.target.closest("a[data-play]");
  if (!link) return;
  event.preventDefault();
  choose(Number(link.dataset.play));
  render();
});

// remove: at once on the page, then on the Pi; back if the Pi failed
const removing = new Set();         // ids removed here, the Pi not done yet
async function removeNote(id) {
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
  const button = event.target.closest(".note-del");
  const id = button?.closest("li")?.dataset.id;
  if (!id) return;
  press(button);
  removeNote(id);
});

// a note: kept when left or on Enter
$("notes-list").addEventListener("change", event => {
  const id = event.target.closest("li")?.dataset.id;
  const note = notes.find(n => n.id === id);
  if (!note || event.target.value.trim() === (note.note || "")) return;
  changeNotes({edit: id, note: event.target.value}).then(setNotes);
});
$("notes-list").addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === "Escape") {
    if (event.key === "Escape") {
      const note = notes.find(n => n.id === event.target.closest("li")?.dataset.id);
      event.target.value = note?.note || "";
    }
    event.target.blur();
  }
});
$("notes-list").addEventListener("focusout", () => setTimeout(renderNotes));

// --- favorites: the star on a row, and the FAVORITE key in the info ---------------

/** Make a station a favorite, or no longer; shown at once, kept on the Pi. */
function toggleFavorite(preset) {
  const station = state?.stations.find(s => s.preset === preset);
  if (!station) return;
  station.favorite = !station.favorite;
  send(`${station.favorite ? "favorite" : "unfavorite"} ${preset}`);
  render();
}

document.addEventListener("click", event => {
  const button = event.target.closest("button[data-fav]");
  if (!button || !button.dataset.fav) return;
  press(button);
  toggleFavorite(Number(button.dataset.fav));
});

$("continents").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  press(button);
  if ("favorites" in button.dataset) return setFilters({favoritesOnly: !favoritesOnly});
  if ("random" in button.dataset) return playRandom();
  // the continent shown, pressed again: back to all
  const name = button.dataset.continent;
  setFilters({continent: name === continent ? "" : name});
});

document.querySelector(".views").addEventListener("click", event => {
  const button = event.target.closest("button[data-view]");
  if (!button) return;
  press(button);
  setView(button.dataset.view);
});

/** Show a view and put it in the address (no history entry: Back leaves the page). */
function setView(name) {
  view = name;
  if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
  showView();
  render();
}

/** The view shown: the root's data-view (style.css), its key pressed. */
function showView() {
  document.documentElement.dataset.view = view;
  for (const button of document.querySelectorAll(".views button"))
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
}

window.addEventListener("hashchange", () => setView(viewFromHash()));

const list = $("stations");
const hovered = event => event.target.closest(".station")?.dataset.preset;
function hover(preset) {            // on the globe, and in the info (render)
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

// the mouse near the list's top or bottom edge scrolls it that way, faster
// nearer the edge (a mouse only: a finger scrolls the list itself)
let edgeSpeed = 0, edgeLast = 0;
function edgeScroll(now) {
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
window.addEventListener("resize", () => { fitHeight(); fitText(); display.resize(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) watch.reconnect(); });

installCaret();
installHoverSound($("sound"));
fitHeight();
fitText();
display.resize();
showView();
const watch = watchState(onState, () => showMessage("no connection"));
setInterval(render, RENDER_MS);

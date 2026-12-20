// @vitest-environment jsdom
// The page's state (radio.ts), with the API faked: what the display
// says, a preset typed, a random station, the stations asked again.

import {afterEach, beforeEach, expect, test, vi} from "vite-plus/test";
import type {State, Station} from "../types";

const api = vi.hoisted(() => ({
  sendCommand: vi.fn(async (_cmd: string) => "sent" as const),
  fetchStations: vi.fn(async (): Promise<Station[]> => []),
  fetchNotes: vi.fn(async () => []),
  changeNotes: vi.fn(async () => []),
}));
vi.mock("@api", () => api);

const station = (preset: number, name: string, more: Partial<Station> = {}): Station => ({
  preset,
  name,
  city: "",
  lat: null,
  lon: null,
  continent: "Europe",
  website: "",
  description: "",
  ...more,
});
const STATIONS = [station(1, "NTS 1", {city: "london", favorite: true}), station(6, "FIP", {city: "paris"})];
const state = (more: Partial<State> = {}): State => ({
  source: "SAT",
  preset: 1,
  on: false,
  playing: false,
  airplay: false,
  title: "",
  service: true,
  muted: false,
  notes: "0",
  beo4note: null,
  stations: "1",
  ...more,
});

/** radio.ts anew: its state from the start. */
async function load() {
  vi.resetModules();
  const radio = await import("./radio");
  const {onKeydown} = await import("./keyboard");
  document.addEventListener("keydown", onKeydown);
  return {...radio, onKeydown};
}
let loaded: Awaited<ReturnType<typeof load>> | null = null;

beforeEach(() => {
  api.fetchStations.mockResolvedValue(STATIONS);
  api.sendCommand.mockClear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  if (loaded) document.removeEventListener("keydown", loaded.onKeydown);
  loaded = null;
  vi.useRealTimers();
});

const key = (k: string) => document.body.dispatchEvent(new KeyboardEvent("keydown", {key: k, bubbles: true}));

test("the display: idle, then the station playing, its name off its title", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  expect(radio.describe()).toMatchObject({line1: "OUVERTURE/N.RADIO", line2: ""});
  await radio.onState(state({on: true, playing: true, preset: 6, title: "FIP - Club Jazzafip"}));
  expect(radio.describe()).toEqual({
    line1: "06 FIP",
    line2: "Club Jazzafip",
    corner: "",
    title: "FIP - Club Jazzafip",
  });
  radio.onKey("pause");
  await radio.onState(state({on: true, preset: 6}));
  expect(radio.describe()).toMatchObject({line1: "06 FIP", line2: "paris", corner: "STOP"});
});

test("a preset typed: on the display, Enter tunes to it", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  key("0");
  key("6");
  expect(radio.describe()).toMatchObject({line1: "06 FIP", line2: "PRESET 06"});
  key("Enter");
  expect(api.sendCommand).toHaveBeenCalledWith("play 6");
  expect(radio.describe()).toMatchObject({line1: "06 FIP", line2: "TUNING..."});
});

test("a preset typed that names no station: said so, nothing sent", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  key("9");
  key("Enter");
  expect(api.sendCommand).not.toHaveBeenCalled();
  expect(radio.page.message).toBe("no station 9");
});

test("random: one the filters let through, and the filters in the address", async () => {
  const radio = (loaded = await load());
  await radio.onState(state({preset: 6}));
  radio.setFilters({favoritesOnly: true});
  expect(location.search).toBe("?fav=1");
  radio.playRandom();
  expect(api.sendCommand).toHaveBeenCalledWith("play 1"); // the only favorite
  expect(radio.page.scrollTo).toEqual({preset: 1}); // its row brought into view
});

test("the stations failed: asked again, shown once they come", async () => {
  vi.useFakeTimers();
  api.fetchStations.mockRejectedValueOnce(new Error("down"));
  const radio = (loaded = await load());
  await radio.onState(state());
  expect(radio.page.state).toBeNull();
  expect(radio.page.message).toBe("no connection");
  await vi.advanceTimersByTimeAsync(2000);
  expect(radio.page.state?.stations).toHaveLength(2);
});

test("a favorite: shown at once, sent, kept through the next state (same list)", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  const before = radio.page.state!.stations;
  radio.toggleFavorite(6);
  expect(api.sendCommand).toHaveBeenCalledWith("favorite 6");
  expect(before.find(s => s.preset === 6)?.favorite).toBeUndefined(); // a new list, the old one as it was
  await radio.onState(state({playing: true}));
  expect(radio.page.state!.stations.find(s => s.preset === 6)?.favorite).toBe(true);
  expect(api.fetchStations).toHaveBeenCalledOnce();
});

// --- previews: a station plays as the mouse points at it, none chosen

test("a preview: plays after a moment, then back to standby (the radio was off)", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: false}));
  radio.preview(6);
  expect(api.sendCommand).not.toHaveBeenCalled(); // not every station brushed past
  await vi.advanceTimersByTimeAsync(100);
  expect(api.sendCommand).toHaveBeenCalledWith("play 6");
  expect(radio.page.previewing).toBe(6);
  radio.preview(null);
  expect(api.sendCommand).toHaveBeenLastCalledWith("standby");
  expect(radio.page.previewing).toBeNull();
});

test("a preview: back to pause when the radio was on, stopped", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true}));
  radio.preview(6);
  await vi.advanceTimersByTimeAsync(100);
  radio.preview(null);
  expect(api.sendCommand).toHaveBeenLastCalledWith("pause");
});

test("RESET: the station chosen out of the address, the filters kept", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  history.replaceState(null, "", "/?fav=1&station=6");
  radio.onKey("standby");
  expect(location.search).toBe("?fav=1");
  expect(api.sendCommand).toHaveBeenCalledWith("standby");
});

test("a flag in the address kept as it came: ?devices, not ?devices=", async () => {
  const radio = (loaded = await load());
  await radio.onState(state());
  history.replaceState(null, "", "/?devices&fav=1&station=6");
  radio.onKey("standby");
  expect(location.search).toBe("?devices&fav=1");
});

test("a preview pressed: chosen, not tuned again, kept when the mouse leaves", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state());
  radio.preview(6);
  await vi.advanceTimersByTimeAsync(100);
  radio.onStation(6);
  radio.preview(null);
  expect(api.sendCommand.mock.calls).toEqual([["play 6"]]);
  expect(radio.page.previewing).toBeNull();
});

test("a station chosen and playing: pointing at another plays nothing", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true, playing: true, preset: 1}));
  radio.preview(6);
  await vi.advanceTimersByTimeAsync(100);
  radio.preview(null);
  expect(api.sendCommand).not.toHaveBeenCalled();
});

test("the globe turned by hand off a preview: standby after, not back as it was", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true}));
  radio.explore({preset: 6, locked: false}, false);
  await vi.advanceTimersByTimeAsync(100);
  expect(api.sendCommand).toHaveBeenCalledWith("play 6");
  expect(radio.page.scrollTo).toEqual({preset: 6});
  radio.explore({preset: 6, locked: false}, true);
  radio.explore(null, false);
  expect(api.sendCommand).toHaveBeenLastCalledWith("standby");
});

test("the globe held: a preview, not chosen; locked, RELEASE TO PLAY, not PLAYING", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true}));
  radio.explore({preset: 6, locked: false}, true);
  await vi.advanceTimersByTimeAsync(100);
  expect(api.sendCommand).toHaveBeenCalledWith("play 6"); // heard
  await radio.onState(state({on: true, playing: true, preset: 6}));
  expect(radio.describe()).toMatchObject({line1: "06 FIP", line2: "paris"});
  radio.explore({preset: 6, locked: true}, true);
  expect(radio.describe().line2).toBe("RELEASE TO PLAY");
  expect(radio.selectedPreset()).toBeNull(); // not chosen
  expect(location.search).toBe("");
});

test("the address: the station chosen only, not one the radio reports nor one previewed", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true, playing: true, preset: 1}));
  expect(location.search).toBe(""); // playing, not chosen here
  radio.onStation(6);
  expect(location.search).toBe("?station=6");
  await radio.onState(state({on: true, playing: true, preset: 6}));
  radio.expire(); // tuned: no longer pending (every RENDER_MS)
  radio.onKey("pause");
  await radio.onState(state({on: true, preset: 6}));
  radio.preview(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(radio.page.previewing).toBe(1);
  await radio.onState(state({on: true, playing: true, preset: 1}));
  expect(location.search).toBe("?station=6");
  radio.setFilters({favoritesOnly: true});
  expect(Object.fromEntries(new URLSearchParams(location.search))).toEqual({fav: "1", station: "6"});
});

test("a preview: the station chosen stays lit and shown, and START plays it after", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true, preset: 6})); // stopped on FIP
  radio.preview(1);
  await vi.advanceTimersByTimeAsync(100);
  await radio.onState(state({on: true, playing: true, preset: 1}));
  expect(radio.selectedPreset()).toBe(6); // the list: FIP, not the one previewed
  radio.preview(null);
  await radio.onState(state({on: true, playing: true, preset: 1})); // a state from before the pause
  await radio.onState(state({on: true, preset: 1})); // paused: the radio on the one previewed
  expect(radio.describe()).toMatchObject({line1: "06 FIP", line2: "paris", corner: "STOP"});
  expect(radio.selectedPreset()).toBe(6);
  radio.onKey("go");
  expect(api.sendCommand).toHaveBeenLastCalledWith("play 6");
});

test("the radio playing another station on its own (its remote): that one is the radio's", async () => {
  vi.useFakeTimers();
  const radio = (loaded = await load());
  await radio.onState(state({on: true, preset: 6}));
  radio.preview(1);
  await vi.advanceTimersByTimeAsync(100);
  radio.preview(null);
  await radio.onState(state({on: true, preset: 1}));
  await radio.onState(state({on: true, playing: true, preset: 1})); // played again on the radio
  expect(radio.page.returnTo).toBeNull();
  expect(radio.selectedPreset()).toBe(1);
});

test("the page loaded with ?station=6: chosen, not played; START plays it", async () => {
  history.replaceState(null, "", "/?station=6");
  const radio = (loaded = await load());
  await radio.onState(state({on: true, preset: 1}));
  expect(api.sendCommand).not.toHaveBeenCalled();
  expect(location.search).toBe("?station=6");
  expect(radio.describe()).toMatchObject({line1: "06 FIP"});
  radio.onKey("go");
  expect(api.sendCommand.mock.calls).toEqual([["play 6"]]);
});

test("?station= playing already: not tuned again; no such station: out of the address", async () => {
  history.replaceState(null, "", "/?station=6");
  let radio = (loaded = await load());
  await radio.onState(state({on: true, playing: true, preset: 6}));
  expect(api.sendCommand).not.toHaveBeenCalled();
  expect(location.search).toBe("?station=6");
  document.removeEventListener("keydown", radio.onKeydown);
  history.replaceState(null, "", "/?station=42&fav=1");
  radio = loaded = await load();
  await radio.onState(state());
  expect(api.sendCommand).not.toHaveBeenCalled();
  expect(location.search).toBe("?fav=1");
});

// --- the view below the list: #info, #notes, else the default

/** The screen wide or not (jsdom's window is 1024 px: wide); change() as when it is resized past it. */
function screenWide(matches: boolean) {
  const media = {matches, change: () => {}, addEventListener: (_: string, f: () => void) => (media.change = f)};
  vi.stubGlobal("matchMedia", () => media);
  return media;
}
afterEach(() => vi.unstubAllGlobals());

test("the views: the globe the default, no anchor of its own; an old #globe link cleaned", async () => {
  screenWide(false);
  history.replaceState(null, "", "/?fav=1#globe");
  const radio = (loaded = await load());
  expect(location.hash).toBe("");
  expect(location.search).toBe("?fav=1");
  expect(radio.page.view).toBe("globe");
  radio.setView("notes");
  expect(location.hash).toBe("#notes");
  radio.setView("globe");
  expect(location.href.endsWith("/?fav=1")).toBe(true);
});

test("a wide screen: the globe beside the page, the info the default, as the screen changes", async () => {
  const media = screenWide(true);
  const radio = (loaded = await load());
  expect(radio.page).toMatchObject({wide: true, view: "info"});
  media.matches = false;
  media.change();
  expect(radio.page).toMatchObject({wide: false, view: "globe"});
  history.replaceState(null, "", "/#notes");
  media.matches = true;
  media.change();
  expect(radio.page).toMatchObject({wide: true, view: "notes"}); // chosen: kept
});

// @vitest-environment jsdom
// The browser build's radio starts on the station in the address
// (?station=6), else on the first.

import {afterEach, expect, test, vi} from "vite-plus/test";
import type {State} from "../types";

async function firstState(search: string) {
  history.replaceState(null, "", `/${search}`);
  vi.resetModules();
  const {watchState} = await import("./browser");
  return new Promise<State>(resolve => {
    const unwatch = watchState(state => {
      unwatch();
      resolve(state);
    });
  });
}

afterEach(() => history.replaceState(null, "", "/"));

test("the station in the address, else the first", async () => {
  expect((await firstState("?station=6")).preset).toBe(6);
  expect((await firstState("?station=99")).preset).toBe(1);
  expect((await firstState("")).preset).toBe(1);
});

test("the admin moves the station tuned to: followed to its new number; deleted: stopped, START still works", async () => {
  vi.useFakeTimers();
  vi.resetModules();
  const {default: all} = await import("./stations.json");
  let list = all;
  vi.stubGlobal("fetch", async (url: string) =>
    url === "/stations.json" ? Response.json(list) : new Response("", {status: 503}),
  );
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const api = await import("./browser");
  await api.fetchStations();
  let state: State | null = null;
  const unwatch = api.watchState(next => (state = next));
  await api.sendCommand("play 6");
  const [five, six] = [5, 6].map(preset => all.find(s => s.preset === preset)!);
  list = all.map(s => (s === five ? {...s, preset: 6} : s === six ? {...s, preset: 5} : s));
  await vi.advanceTimersByTimeAsync(61000);
  expect(state).toMatchObject({preset: 5, on: true});

  list = all.filter(s => s !== six);
  await vi.advanceTimersByTimeAsync(61000);
  expect(state).toMatchObject({preset: 1, playing: false});
  play.mockClear();
  expect(await api.sendCommand("go")).toBe("sent");
  expect(play).toHaveBeenCalled();
  unwatch();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a note and a favorite from another tab: kept with this one's", async () => {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal("fetch", async () => new Response("", {status: 503}));
  const api = await import("./browser");
  const {unsent} = await import("./account");
  const other = {id: "other", time: "2026-01-01T00:00:00.000Z", title: "Other - Song", station: "S"};
  const fromTab = (key: string, value: unknown) => {
    localStorage.setItem(key, JSON.stringify(value));
    dispatchEvent(new StorageEvent("storage", {key}));
  };
  fromTab("radio-web-demo-notes", [other]);
  fromTab("radio-web-notes-changed", ["other"]);
  fromTab("radio-web-demo-favorites", ["FIP"]);
  await api.changeNotes({add: {title: "Mine - Song", station: "NOWHERE"}});
  await api.sendCommand("favorite 1");
  const kept = (key: string) => JSON.parse(localStorage.getItem(key)!);
  expect(kept("radio-web-demo-notes").map((n: {title: string}) => n.title)).toEqual(["Mine - Song", "Other - Song"]);
  expect(kept("radio-web-demo-favorites")).toEqual(["FIP", "NTS 1"]);
  expect(unsent.notes.size).toBe(2);
  vi.unstubAllGlobals();
});

test("hidden: the site not asked every minute; shown again: at once", async () => {
  vi.useFakeTimers();
  vi.resetModules();
  const asked = vi.fn(async (_url: string) => new Response("", {status: 503}));
  vi.stubGlobal("fetch", asked);
  const {startListeners, stopListeners} = await import("./listeners");
  await import("./browser");
  await startListeners("b-1");
  const calls = () => asked.mock.calls.filter(([url]) => url === "/stations.json" || url === "api/here").length;
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  asked.mockClear();
  await vi.advanceTimersByTimeAsync(5 * 60000);
  expect(calls()).toBe(0);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(calls()).toBeGreaterThanOrEqual(2);
  stopListeners();
  hidden.mockRestore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

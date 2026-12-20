// @vitest-environment jsdom
// The play time (played.ts): counted each tick while a station plays, not
// across a long gap (asleep); what was sent off the unsent, the rest kept.

import {expect, test, vi} from "vite-plus/test";
import {addPlayed, countPlayed, playedMs, playedSent, playedUnsent} from "./played";

test("counted while it plays, not while stopped nor across a gap; sent once", () => {
  vi.useFakeTimers();
  let heard: string | undefined = "FIP";
  const timer = countPlayed(() => heard);
  vi.advanceTimersByTime(3000);
  expect(playedMs("FIP")).toBe(3000);
  heard = undefined;
  vi.advanceTimersByTime(3000);
  expect(playedMs("FIP")).toBe(3000);
  heard = "FIP";
  vi.setSystemTime(Date.now() + 10 * 60_000); // asleep: the clock on, no tick
  vi.advanceTimersByTime(1000);
  expect(playedMs("FIP")).toBe(3000);
  clearInterval(timer);
  vi.useRealTimers();

  playedSent({FIP: 3000}, {FIP: 5000});
  addPlayed("FIP", 500); // heard after
  expect(playedUnsent.value).toEqual({FIP: 500});
  expect(playedMs("FIP")).toBe(5500);
  expect(JSON.parse(localStorage.getItem("radio-web-played")!)).toEqual({FIP: 500});
});

// @vitest-environment jsdom
// A city's station, pointed at or chosen on the globe: the one playing
// there, else one another listens to, else its favorite, else its first.
// (The globe itself needs WebGL.)

import {expect, test} from "vite-plus/test";
import {Globe} from "./globe";

const city = (active: number | null, favorites: number[], heard: number[] = []) =>
  Globe.prototype.cityPreset.call(
    Object.assign(Object.create(Globe.prototype) as Globe, {
      presets: [[3, 5, 9]],
      active,
      favorites: new Set(favorites),
      heard,
    }),
    0,
  );

test("a city's station: playing, else favorite, else first", () => {
  expect(city(null, [])).toBe(3);
  expect(city(null, [5, 9])).toBe(5);
  expect(city(9, [5])).toBe(9);
  expect(city(42, [9])).toBe(9); // playing elsewhere
});

test("a city's station: another listens there before a favorite or the first", () => {
  expect(city(null, [], [9])).toBe(9);
  expect(city(null, [5], [9])).toBe(9); // heard before favorite
  expect(city(9, [5], [3])).toBe(9); // playing wins over heard
});

test("the red dot blinks only on the city playing: steady on another pointed at", () => {
  const globe = Object.assign(Object.create(Globe.prototype) as Globe, {
    playing: true,
    active: 5,
    index: new Map([
      [3, 0],
      [5, 0],
      [7, 1],
    ]),
  });
  expect(globe.playingAt(0)).toBe(true);
  expect(globe.playingAt(1)).toBe(false);
  globe.playing = false;
  expect(globe.playingAt(0)).toBe(false);
});

test("let go: the station explored chosen only once held steady LOCK_MS (1 s), not before", () => {
  const globe = Object.assign(Object.create(Globe.prototype) as Globe, {
    presets: [[3]],
    active: null,
    favorites: new Set(),
    heard: [],
    explored: 0,
    steady: {x: 0, y: 0, since: 1000},
  });
  expect(globe.releasedPreset(1500)).toBeNull(); // played as explored, maybe: not chosen
  expect(globe.releasedPreset(1999)).toBeNull();
  expect(globe.releasedPreset(2000)).toBe(3);
  globe.explored = -1; // none near
  expect(globe.releasedPreset(5000)).toBeNull();
});

test("turning slowly round: on from where it was left, its tilt kept, not back to where it started", () => {
  const globe = Object.assign(Object.create(Globe.prototype) as Globe, {yaw: 3, tilt: 1});
  for (let i = 0; i < 60 * 20; i++) globe.turn(1 / 60, -1);
  expect(globe.yaw).toBeCloseTo(3 + 20 * 0.12, 6); // SPIN: 0.12 a second
  expect(globe.tilt).toBe(1);
});

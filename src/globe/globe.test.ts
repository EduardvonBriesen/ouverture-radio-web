// @vitest-environment jsdom
// A city's station, pointed at or chosen on the globe: the one playing
// there, else its favorite, else its first. (The globe itself needs WebGL.)

import {expect, test} from "vite-plus/test";
import {Globe, clockYaw} from "./globe";

const city = (active: number | null, favorites: number[]) =>
  Globe.prototype.cityPreset.call(
    Object.assign(Object.create(Globe.prototype) as Globe, {
      presets: [[3, 5, 9]],
      active,
      favorites: new Set(favorites),
    }),
    0,
  );

test("a city's station: playing, else favorite, else first", () => {
  expect(city(null, [])).toBe(3);
  expect(city(null, [5, 9])).toBe(5);
  expect(city(9, [5])).toBe(9);
  expect(city(42, [9])).toBe(9); // playing elsewhere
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
    explored: 0,
    steady: {x: 0, y: 0, since: 1000},
  });
  expect(globe.releasedPreset(1500)).toBeNull(); // played as explored, maybe: not chosen
  expect(globe.releasedPreset(1999)).toBeNull();
  expect(globe.releasedPreset(2000)).toBe(3);
  globe.explored = -1; // none near
  expect(globe.releasedPreset(5000)).toBeNull();
});

test("turning slowly round: two globes, turned apart, in step with the clock again", () => {
  const globe = (yaw: number, tilt: number) => Object.assign(Object.create(Globe.prototype) as Globe, {yaw, tilt});
  const a = globe(0, 0),
    b = globe(3, 1);
  let now = 1_700_000_000_000;
  for (let i = 0; i < 60 * 20; i++) {
    now += 1000 / 60;
    a.turn(1 / 60, -1, now);
    b.turn(1 / 60, -1, now);
  }
  const off = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
  expect(off(a.yaw, clockYaw(now))).toBeLessThan(0.001);
  expect(off(b.yaw, clockYaw(now))).toBeLessThan(0.001);
  expect(Math.abs(a.tilt - b.tilt)).toBeLessThan(0.001);
});

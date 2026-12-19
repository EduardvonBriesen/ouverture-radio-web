// @vitest-environment jsdom
// A city's station, pointed at or chosen on the globe: the one playing
// there, else its favorite, else its first. (The globe itself needs WebGL.)

import {expect, test} from "vite-plus/test";
import {Globe} from "./globe";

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

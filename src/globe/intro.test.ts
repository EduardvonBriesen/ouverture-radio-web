// @vitest-environment jsdom
// The intro's timing: five seconds, every city in view when its station lands,
// each station down exactly on its city.

import {expect, test} from "vite-plus/test";
import STATIONS from "../api/stations.json";
import {rotationFor} from "./globe";
import {INTRO_END, SHIFT_AT, START_YAW, arriving, flight, cityAt, landings, shifted, turned} from "./intro";

const TILT = (25 * Math.PI) / 180; // globe.ts REST_PITCH
const cities = STATIONS.filter(s => s.lat != null && s.lon != null).map(s => {
  const lat = (s.lat! * Math.PI) / 180,
    lon = (s.lon! * Math.PI) / 180;
  return {lon, vector: [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]};
});

test("the whole of it five seconds", () => {
  expect(INTRO_END).toBe(5);
  expect([shifted(SHIFT_AT), shifted(INTRO_END)]).toEqual([0, 1]);
  expect(Math.max(...landings(cities, START_YAW))).toBeLessThanOrEqual(SHIFT_AT);
});

test("every city in view when its station lands, the station there", () => {
  const lands = landings(cities, START_YAW);
  cities.forEach((city, n) => {
    const place = cityAt(city, rotationFor(START_YAW + turned(lands[n]), TILT));
    expect(place[2], STATIONS[n].name).toBeGreaterThan(0);
    flight(n, place, 0).forEach((at, axis) => expect(at).toBeCloseTo(place[axis]));
    expect(Math.hypot(...flight(n, place, 1))).toBeGreaterThan(1.2); // over it before
  });
});

test("the stations off the screen at the start, in orbit before they come down", () => {
  const far = 4;
  landings(cities, START_YAW).forEach((land, n) => {
    const [x, y, z] = flight(n, [0, 0, 1], land);
    const [dx, dy] = arriving(n, land, 0, far);
    expect(Math.hypot(x + dx, y + dy), `${z}`).toBeGreaterThanOrEqual(far);
    expect(Math.hypot(...arriving(n, land, land - 0.65, far))).toBeCloseTo(0); // coming down
  });
});

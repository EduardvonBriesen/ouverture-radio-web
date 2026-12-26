// @vitest-environment jsdom
// The intro's timing: five seconds, every city in view when it is hit,
// each station down exactly on its city.

import {expect, test} from "vite-plus/test";
import STATIONS from "../api/stations.json";
import {rotationFor} from "./globe";
import {INTRO_END, RIPPLE, SHIFT_AT, START_YAW, arriving, flight, hitPoint, landings, shifted, turned} from "./intro";

const TILT = (25 * Math.PI) / 180; // globe.ts REST_PITCH
const cities = STATIONS.filter(s => s.lat != null && s.lon != null).map(s => {
  const lat = (s.lat! * Math.PI) / 180,
    lon = (s.lon! * Math.PI) / 180;
  return {lon, vector: [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]};
});

test("the whole of it five seconds", () => {
  expect(INTRO_END).toBe(5);
  expect([shifted(SHIFT_AT), shifted(INTRO_END)]).toEqual([0, 1]);
  expect(Math.max(...landings(cities, START_YAW)) + RIPPLE).toBeLessThanOrEqual(INTRO_END);
});

test("every city in view when it is hit, the station there", () => {
  const lands = landings(cities, START_YAW);
  cities.forEach((city, n) => {
    const hit = hitPoint(city, rotationFor(START_YAW + turned(lands[n]), TILT));
    expect(hit[2], STATIONS[n].name).toBeGreaterThan(0);
    flight(n, hit, 0).forEach((at, axis) => expect(at).toBeCloseTo(hit[axis]));
    expect(Math.hypot(...flight(n, hit, 1))).toBeGreaterThan(1.2); // in orbit before
  });
});

test("the stations off the screen at the start, in orbit before they dive", () => {
  const far = 4;
  landings(cities, START_YAW).forEach((land, n) => {
    const [x, y, z] = flight(n, [0, 0, 1], land);
    const [dx, dy] = arriving(n, land, 0, far);
    expect(Math.hypot(x + dx, y + dy), `${z}`).toBeGreaterThanOrEqual(far);
    expect(Math.hypot(...arriving(n, land, land - 0.35, far))).toBeCloseTo(0); // halfway down
  });
});

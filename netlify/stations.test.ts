import {expect, test} from "vite-plus/test";
import {byPreset, isAdmin, parseStation, publicFields, swapPresets} from "./stations";

const STATION = {
  name: "FIP",
  city: "Paris",
  continent: "Europe",
  website: "https://fip.fr",
  description: "A station.",
  url: "https://stream.fip.fr/fip",
  lat: 48.85,
  lon: 2.35,
};

test("a station's own fields, cut to length; anything else refused", () => {
  expect(parseStation(STATION)).toEqual(STATION);
  expect(parseStation({...STATION, name: "x".repeat(200)})?.name).toBe("x".repeat(100));
  expect(parseStation({...STATION, preset: 3})).toEqual({...STATION, preset: 3});
  expect(parseStation({...STATION, instagram: "fip_radio", titles: false, volume_db: -2, hidden: true})).toEqual({
    ...STATION,
    instagram: "fip_radio",
    titles: false,
    volume_db: -2,
    hidden: true,
  });
  expect(parseStation({...STATION, lat: null, lon: null})).toEqual({...STATION, lat: null, lon: null});

  expect(parseStation(null)).toBeNull();
  expect(parseStation({...STATION, name: ""})).toBeNull();
  expect(parseStation({...STATION, website: "not a url"})).toBeNull();
  expect(parseStation({...STATION, url: "ftp://nope"})).toBeNull();
  expect(parseStation({...STATION, lat: 91})).toBeNull();
  expect(parseStation({...STATION, lon: -181})).toBeNull();
  expect(parseStation({...STATION, titles: "no"})).toBeNull();
  expect(parseStation({...STATION, hidden: "yes"})).toBeNull();
  expect(parseStation({...STATION, preset: 0})).toBeNull();
  expect(parseStation({...STATION, preset: 1.5})).toBeNull();
});

test("public fields: preset ascending, hidden stations left out, hidden itself gone (url and titles stay: a listener needs them)", () => {
  const list = [
    {...STATION, preset: 2, name: "Off air", hidden: true},
    {...STATION, preset: 3, titles: false},
    {...STATION, preset: 1, name: "First"},
  ];
  expect(publicFields(list)).toEqual([
    {...STATION, preset: 1, name: "First"},
    {...STATION, preset: 3, titles: false},
  ]);
});

test("every station, its preset ascending - storage order does not matter", () => {
  const list = [
    {...STATION, preset: 3, name: "C"},
    {...STATION, preset: 1, name: "A"},
    {...STATION, preset: 2, name: "B"},
  ];
  expect(byPreset(list).map(s => s.name)).toEqual(["A", "B", "C"]);
});

test("swapPresets: two stations trade numbers; anything else refused", () => {
  const list = [
    {...STATION, preset: 1, name: "A"},
    {...STATION, preset: 2, name: "B"},
    {...STATION, preset: 3, name: "C"},
  ];
  expect(swapPresets(list, 1, 2)).toEqual([
    {...STATION, preset: 2, name: "A"},
    {...STATION, preset: 1, name: "B"},
    {...STATION, preset: 3, name: "C"},
  ]);
  expect(swapPresets(list, 1, 1)).toBeNull(); // the same one
  expect(swapPresets(list, 1, 4)).toBeNull(); // not a kept preset
});

test("the admin role, from app_metadata.roles; none, or no user: not an admin", () => {
  expect(isAdmin({roles: ["admin"]})).toBe(true);
  expect(isAdmin({roles: ["editor"]})).toBe(false);
  expect(isAdmin({})).toBe(false);
  expect(isAdmin(null)).toBe(false);
});

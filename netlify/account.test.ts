import {expect, test} from "vite-plus/test";
import {parse} from "./account";

test("a note's own fields, cut to length; anything else refused", () => {
  const sent = {
    notes: [{id: "a", time: "2026-01", title: "x".repeat(400), station: "S", status: "unknown", extra: 1}],
    removed: ["b"],
  };
  expect(parse(JSON.stringify(sent))).toEqual({
    notes: [{id: "a", time: "2026-01", title: "x".repeat(300), station: "S", status: "unknown"}],
    removed: ["b"],
    favorites: {},
    settings: {},
    played: {},
  });
  const more = {notes: [], removed: [], favorites: {FIP: true, "NTS 1": false}, settings: {service: "spotify", x: 1}};
  expect(parse(JSON.stringify(more))).toEqual({...more, settings: {service: "spotify"}, played: {}});
  expect(parse('{"notes": [], "removed": [], "played": {"FIP": 60000}}')?.played).toEqual({FIP: 60000});
  expect(parse('{"notes": [], "removed": [], "played": {"FIP": -1}}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "played": {"FIP": "1"}}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "played": [1]}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "favorites": {"FIP": 1}}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "settings": {"service": "tidal"}}')).toBeNull();
  // the handle: one, its capitals kept, or "" (none); offline: true or false
  expect(parse('{"notes": [], "removed": [], "settings": {"handle": "@Ana", "offline": true}}')?.settings).toEqual({
    handle: "Ana",
    offline: true,
  });
  expect(parse('{"notes": [], "removed": [], "settings": {"offline": "yes"}}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "settings": {"handle": ""}}')?.settings).toEqual({handle: ""});
  expect(parse('{"notes": [], "removed": [], "settings": {"handle": "a b"}}')).toBeNull();
  expect(parse("nope")).toBeNull();
  expect(parse("null")).toBeNull();
  expect(parse('{"notes": [{"id": 1, "time": "t"}], "removed": []}')).toBeNull();
  expect(parse('{"notes": [], "removed": [1]}')).toBeNull();
});

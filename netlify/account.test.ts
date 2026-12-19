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
  });
  const more = {notes: [], removed: [], favorites: {FIP: true, "NTS 1": false}, settings: {service: "spotify", x: 1}};
  expect(parse(JSON.stringify(more))).toEqual({...more, settings: {service: "spotify"}});
  expect(parse('{"notes": [], "removed": [], "favorites": {"FIP": 1}}')).toBeNull();
  expect(parse('{"notes": [], "removed": [], "settings": {"service": "tidal"}}')).toBeNull();
  expect(parse("nope")).toBeNull();
  expect(parse("null")).toBeNull();
  expect(parse('{"notes": [{"id": 1, "time": "t"}], "removed": []}')).toBeNull();
  expect(parse('{"notes": [], "removed": [1]}')).toBeNull();
});

import {expect, test} from "vite-plus/test";
import {combine, starred} from "./sync";
import type {Note} from "../types";

const note = (id: string, time: string, title = id): Note => ({id, time, title, station: "S"});

test("the changed over the base, less the removed, newest first", () => {
  const base = [note("b", "2026-02"), note("a", "2026-01"), note("c", "2026-03")];
  const changed = [note("a", "2026-01", "edited"), note("d", "2026-04")];
  expect(combine(base, changed, ["c"])).toEqual([
    note("d", "2026-04"),
    note("b", "2026-02"),
    note("a", "2026-01", "edited"),
  ]);
});

test("the favorites with the stations starred and unstarred", () => {
  expect(starred(["A", "B"], {B: false, C: true, D: false})).toEqual(["A", "C"]);
});

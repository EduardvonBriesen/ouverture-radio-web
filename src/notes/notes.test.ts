// @vitest-environment jsdom
// A note's time as the list shows it, and the search: its words in a
// note's titles, date (with the year) or station.

import {expect, test, vi} from "vite-plus/test";
import type {Note} from "../types";

vi.mock("@api", () => ({}));
const {matches, notes, noteTime} = await import("./notes");

const note: Note = {id: "a", time: "2025-12-18T15:15:00", title: "Björk - Joga", station: "FIP"};

test("noteTime: day, month, hour; the year only when not this one", () => {
  expect(noteTime("2025-12-18T15:05:00")).toBe("18 dec 2025 15:05");
  expect(noteTime(new Date(new Date().getFullYear(), 0, 2, 9, 7).toISOString())).toBe("2 jan 09:07");
  expect(noteTime("not a date")).toBe("");
});

test("the search: every word somewhere, no case or accents, the date's year too", () => {
  for (const [search, found] of [
    ["bjork fip", true],
    ["18 dec 2025", true],
    ["2025-12-18", true],
    ["jazz", false],
  ] as const) {
    notes.search = search;
    expect(matches(note), search).toBe(found);
  }
});

import {expect, test} from "vite-plus/test";
import {findNoted, looksLikeSong, withStation, withoutStation} from "./text";
import type {Note} from "../types";

test("withStation: the name before the title, once", () => {
  expect(withStation("NTS 1 - Deep Medi", "NTS 1")).toBe("NTS 1 - Deep Medi");
  expect(withStation("Club Jazzafip", "FIP")).toBe("FIP - Club Jazzafip");
  expect(withStation("| news", "FM4")).toBe("FM4 | news");
  expect(withStation("- FM4 Morgen", "FM4")).toBe("FM4 - FM4 Morgen");
  expect(withStation("radio raheem: Ève", "Radio Raheem")).toBe("radio raheem: Ève");
});

test("withoutStation: the name and separators it starts with, off", () => {
  expect(withoutStation("NTS 1 - DEEP MEDI - 2026 Wrap", "NTS 1")).toBe("DEEP MEDI - 2026 Wrap");
  expect(withoutStation("| news", "FM4")).toBe("news");
  expect(withoutStation("- FM4 Morgen", "FM4")).toBe("Morgen");
  expect(withoutStation("Club Jazzafip", "FIP")).toBe("Club Jazzafip");
  expect(withoutStation("FIPSTER", "FIP")).toBe("FIPSTER");
  expect(withoutStation("radio raheem: Ève", "Radio Raheem")).toBe("Ève");
});

test("looksLikeSong: Artist - Title, not a show", () => {
  expect(looksLikeSong("Bonobo - Kerala")).toBe(true);
  expect(looksLikeSong("Bonobo – Kerala")).toBe(true);
  expect(looksLikeSong("Club Jazzafip")).toBe(false);
  expect(looksLikeSong("Lo-Fi")).toBe(false);
  expect(looksLikeSong(" - ")).toBe(false);
  expect(looksLikeSong(undefined)).toBe(false);
});

test("findNoted: a song by any of its titles, a show only while identifying", () => {
  const note = (n: Partial<Note>): Note => ({id: "x", time: "", title: "", station: "FIP", ...n});
  const renamed = note({title: "Bonobo - Kerala (Edit)", heard: "BONOBO - KERALA", identified: "Bonobo - Kerala"});
  expect(findNoted([renamed], {title: "BONOBO - KERALA", station: "FIP"})).toBe(renamed);
  expect(findNoted([renamed], {title: "Bonobo - Kerala", station: "FIP"})).toBe(renamed);
  expect(findNoted([renamed], {title: "BONOBO - KERALA", station: "FM4"})).toBeUndefined();

  const show = note({title: "", heard: "Club Jazzafip", status: "identifying"});
  expect(findNoted([show], {title: "Club Jazzafip", station: "FIP"})).toBe(show);
  // identified since: the next song in the show is noted on its own
  expect(findNoted([{...show, status: undefined}], {title: "Club Jazzafip", station: "FIP"})).toBeUndefined();
});

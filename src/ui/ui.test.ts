// @vitest-environment jsdom
// The reusable keys: a Key's word on the display and its press; the tabs'
// keyboard (one tab stop, the arrows, Home, End) and selection.

import {fireEvent, render, screen} from "@testing-library/svelte";
import {expect, test, vi} from "vite-plus/test";
import {hint} from "./hint.svelte";
import Key from "./Key.svelte";
import Tabs from "./Tabs.svelte";

test("Key: its word on the display while focused, pressed when clicked", async () => {
  const onclick = vi.fn();
  render(Key, {text: "VOL-", "aria-label": "VOL-: volume down", word: "VOL-", onclick});
  const key = screen.getByRole("button", {name: "VOL-: volume down"});
  key.focus();
  await Promise.resolve();
  expect(hint.word).toBe("VOL-");
  await fireEvent.click(key);
  expect(onclick).toHaveBeenCalledOnce();
  expect(key.classList.contains("pressed")).toBe(true);
  key.blur();
  await Promise.resolve();
  expect(hint.word).toBe("");
});

test("Key: its label, else its text, when it has no word", async () => {
  render(Key, {text: "START"});
  screen.getByRole("button", {name: "START"}).focus();
  await Promise.resolve();
  expect(hint.word).toBe("START");
});

test("Tabs: one tab stop, the arrows move round, a press selects", async () => {
  const onselect = vi.fn();
  render(Tabs, {tabs: [{id: "globe", text: "GLOBE"}, {id: "info", text: "INFO"}, {id: "notes", text: "NOTES"}],
                selected: "info", onselect, prefix: "view", "aria-label": "View"});
  const [globe, info, notes] = screen.getAllByRole("tab");
  expect(screen.getByRole("tablist", {name: "View"})).toBeTruthy();
  expect([globe, info, notes].map(t => t.tabIndex)).toEqual([-1, 0, -1]);
  expect(info.getAttribute("aria-selected")).toBe("true");
  expect(notes.id).toBe("view-notes");

  info.focus();
  await fireEvent.keyDown(info, {key: "ArrowRight"});
  expect(document.activeElement).toBe(notes);
  await fireEvent.keyDown(notes, {key: "ArrowRight"});
  expect(document.activeElement).toBe(globe);         // round to the first
  await fireEvent.keyDown(globe, {key: "End"});
  expect(document.activeElement).toBe(notes);
  expect(onselect).not.toHaveBeenCalled();            // focus alone selects nothing
  await fireEvent.click(notes);
  expect(onselect).toHaveBeenCalledWith("notes");
});

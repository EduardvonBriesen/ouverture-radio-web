// @vitest-environment jsdom
// A note's fields: Enter keeps what was typed, but not while an input method
// composes (its Enter picks the characters); Escape puts it back.

import {fireEvent, render, screen} from "@testing-library/svelte";
import {expect, test, vi} from "vite-plus/test";
import type {Note} from "../types";

const api = vi.hoisted(() => ({
  sendCommand: vi.fn(async () => "sent" as const),
  fetchStations: vi.fn(async () => []),
  fetchNotes: vi.fn(async () => []),
  changeNotes: vi.fn(async (): Promise<Note[] | null> => []),
}));
vi.mock("@api", () => api);

const {default: NoteItem} = await import("./NoteItem.svelte");
const {notes} = await import("./notes.svelte");
const note: Note = {id: "a", time: "2026-12-18T15:15:00Z", title: "Bonobo - Kerala", station: "FIP", heard: "Bonobo - Kerala"};
notes.list = [note];               // the notes it is one of

test("Enter while composing: the field stays, nothing kept", async () => {
  render(NoteItem, {note, hidden: false});
  const field = screen.getByRole("textbox", {name: "Note"});
  field.focus();
  await fireEvent.input(field, {target: {value: "日本"}});
  await fireEvent.keyDown(field, {key: "Enter", isComposing: true});
  await fireEvent.keyDown(field, {key: "Enter", keyCode: 229});
  expect(document.activeElement).toBe(field);
  expect(api.changeNotes).not.toHaveBeenCalled();
});

test("Enter: kept; Escape: back as it was", async () => {
  render(NoteItem, {note, hidden: false});
  const field = screen.getByRole("textbox", {name: "Note"}) as HTMLTextAreaElement;
  field.focus();
  await fireEvent.keyDown(field, {key: "Escape"});
  expect(document.activeElement).not.toBe(field);
  expect(field.value).toBe("");

  field.focus();
  field.value = "great track";
  await fireEvent.keyDown(field, {key: "Enter"});
  await fireEvent.change(field);                    // left: the browser's change
  expect(api.changeNotes).toHaveBeenCalledWith({edit: "a", note: "great track"});
});

test("a note named by its title: its remove key", () => {
  render(NoteItem, {note, hidden: false});
  expect(screen.getByRole("button", {name: "Remove Bonobo - Kerala"})).toBeTruthy();
});

// @vitest-environment jsdom
// A note's fields: Enter keeps what was typed, but not while an input method
// composes (its Enter picks the characters); Escape puts it back.

import {act, cleanup, fireEvent, render, screen} from "@testing-library/preact";
import {afterEach, expect, test, vi} from "vite-plus/test";
import type {Note} from "../types";

const api = vi.hoisted(() => ({
  sendCommand: vi.fn(async () => "sent" as const),
  fetchStations: vi.fn(async () => []),
  fetchNotes: vi.fn(async () => []),
  changeNotes: vi.fn(async (): Promise<Note[] | null> => []),
}));
vi.mock("@api", () => api);

const {NoteItem} = await import("./NoteItem");
const {notes} = await import("./notes");
const {page} = await import("../radio/radio");
const note: Note = {
  id: "a",
  time: "2026-12-18T15:15:00Z",
  title: "Bonobo - Kerala",
  station: "FIP",
  heard: "Bonobo - Kerala",
};
notes.list = [note]; // the notes it is one of
afterEach(cleanup);

test("Enter while composing: the field stays, nothing kept", async () => {
  render(<NoteItem note={note} hidden={false} />);
  const field = screen.getByRole("textbox", {name: "Note"});
  await act(() => field.focus());
  fireEvent.input(field, {target: {value: "日本"}});
  fireEvent.keyDown(field, {key: "Enter", isComposing: true});
  fireEvent.keyDown(field, {key: "Enter", keyCode: 229});
  expect(document.activeElement).toBe(field);
  expect(api.changeNotes).not.toHaveBeenCalled();
});

test("Enter: kept; Escape: back as it was", async () => {
  render(<NoteItem note={note} hidden={false} />);
  const field = screen.getByRole("textbox", {name: "Note"}) as HTMLTextAreaElement;
  await act(() => field.focus());
  fireEvent.keyDown(field, {key: "Escape"});
  expect(document.activeElement).not.toBe(field);
  expect(field.value).toBe("");

  await act(() => field.focus());
  field.value = "great track";
  fireEvent.keyDown(field, {key: "Enter"});
  fireEvent.change(field); // left: the browser's change
  expect(api.changeNotes).toHaveBeenCalledWith({edit: "a", note: "great track"});
});

test("a note named by its title: its remove key", () => {
  render(<NoteItem note={note} hidden={false} />);
  expect(screen.getByRole("button", {name: "Remove Bonobo - Kerala"})).toBeTruthy();
});

test("what is typed stays when the page renders again; a new title from the Pi comes in", () => {
  const {rerender} = render(<NoteItem note={note} hidden={false} />);
  const title = screen.getByRole("textbox", {name: "Title"}) as HTMLInputElement;
  expect(title.value).toBe("Bonobo - Kerala");
  title.value = "Bonobo - Ker"; // being typed
  rerender(<NoteItem note={{...note}} hidden={false} />);
  expect(title.value).toBe("Bonobo - Ker");
  rerender(<NoteItem note={{...note, title: "Bonobo - Cirrus"}} hidden={false} />);
  expect(title.value).toBe("Bonobo - Cirrus");
});

test("its station hovered: shown as one hovered in the list, no longer when left", () => {
  page.state = {stations: [{preset: 6, name: "FIP"}]} as typeof page.state;
  render(<NoteItem note={note} hidden={false} />);
  const station = screen.getByRole("button", {name: "Play FIP"});
  fireEvent.pointerEnter(station, {pointerType: "touch"});
  expect(page.hoveredPreset).toBe(6);
  fireEvent.pointerLeave(station, {pointerType: "touch"});
  expect(page.hoveredPreset).toBeNull();
  page.state = null;
});

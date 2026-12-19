// @vitest-environment jsdom
// The reusable keys: a Key's word on the display and its press; the tabs'
// keyboard (one tab stop, the arrows, Home, End) and selection.

import {act, cleanup, fireEvent, render, screen} from "@testing-library/preact";
import {afterEach, expect, test, vi} from "vite-plus/test";
import {hint} from "./hint";
import {Key} from "./Key";
import {StartScreen} from "./StartScreen";
import {Tabs} from "./Tabs";

afterEach(cleanup);

test("Key: its word on the display while focused, pressed when clicked", async () => {
  const onclick = vi.fn();
  render(<Key text="VOL-" aria-label="VOL-: volume down" word="VOL-" onClick={onclick} />);
  const key = screen.getByRole("button", {name: "VOL-: volume down"});
  await act(() => key.focus());
  expect(hint.word).toBe("VOL-");
  fireEvent.click(key);
  expect(onclick).toHaveBeenCalledOnce();
  expect(key.classList.contains("pressed")).toBe(true);
  await act(() => key.blur());
  expect(hint.word).toBe("");
});

test("Key: clicked with the mouse (focused, not shown so): its word gone as the mouse leaves", async () => {
  render(<Key text="MUTE" />);
  const key = screen.getByRole("button", {name: "MUTE"});
  vi.spyOn(key, "matches").mockImplementation(selector => selector !== ":focus-visible"); // jsdom cannot tell
  fireEvent.pointerEnter(key);
  await act(() => key.focus());
  fireEvent.click(key);
  expect(hint.word).toBe("MUTE");
  await act(() => {
    fireEvent.pointerLeave(key);
  });
  expect(hint.word).toBe("");
});

test("Key: its label, else its text, when it has no word", async () => {
  render(<Key text="START" />);
  await act(() => screen.getByRole("button", {name: "START"}).focus());
  expect(hint.word).toBe("START");
});

test("Tabs: one tab stop, the arrows move round, a press selects", async () => {
  const onselect = vi.fn();
  render(
    <Tabs
      tabs={[
        {id: "globe", text: "GLOBE"},
        {id: "info", text: "INFO"},
        {id: "notes", text: "NOTES"},
      ]}
      selected="info"
      onSelect={onselect}
      prefix="view"
      aria-label="View"
    />,
  );
  const [globe, info, notes] = screen.getAllByRole("tab");
  expect(screen.getByRole("tablist", {name: "View"})).toBeTruthy();
  expect([globe, info, notes].map(t => t.tabIndex)).toEqual([-1, 0, -1]);
  expect(info.getAttribute("aria-selected")).toBe("true");
  expect(notes.id).toBe("view-notes");

  await act(() => info.focus());
  fireEvent.keyDown(info, {key: "ArrowRight"});
  expect(document.activeElement).toBe(notes);
  fireEvent.keyDown(notes, {key: "ArrowRight"});
  expect(document.activeElement).toBe(globe); // round to the first
  fireEvent.keyDown(globe, {key: "End"});
  expect(document.activeElement).toBe(notes);
  expect(onselect).not.toHaveBeenCalled(); // focus alone selects nothing
  fireEvent.click(notes);
  expect(onselect).toHaveBeenCalledWith("notes");
});

test("StartScreen: POWER alone, not lit till hovered or focused; a click on it or anywhere starts, once", () => {
  const onstart = vi.fn();
  render(<StartScreen onStart={onstart} />);
  const power = screen.getByRole("button", {name: "Power: the radio with its sound"});
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(document.activeElement).not.toBe(power);
  fireEvent.click(power);
  expect(onstart).toHaveBeenCalledOnce();
  fireEvent.click(document.body);
  expect(onstart).toHaveBeenCalledTimes(2);
});

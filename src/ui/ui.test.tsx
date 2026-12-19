// @vitest-environment jsdom
// The reusable keys: a Key's word on the display and its press; the tabs'
// keyboard (one tab stop, the arrows, Home, End) and selection.

import {act, cleanup, fireEvent, render, screen} from "@testing-library/preact";
import {afterEach, expect, test, vi} from "vite-plus/test";
import {hint} from "./hint";
import {Key} from "./Key";
import {GridCursor} from "./GridCursor";
import {gridDot, redDot, scrollOnDots} from "./layout";
import {haptic} from "./sound";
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

test("the mouse: the globe's 2x2 red dot, its size on the screen", () => {
  // a 2x screen: the display's pitch 3 px (6 device px, a 5 px dot and a gap)
  const dot = redDot(3, 2);
  expect([dot.size, dot.pitch]).toEqual([5.5, 3]);
  const svg = decodeURIComponent(dot.url);
  expect(svg).toContain("viewBox='0 0 11 11'");
  expect(svg.match(/<rect /g)).toHaveLength(4);
  expect(svg).toContain("<rect x='6' y='6' width='5' height='5'/>");
});

test("GridCursor: on the grid of dots, the pointer nearest its middle; none over a text field", () => {
  render(
    <>
      <GridCursor grid={() => ({pitch: 3, x: 10, y: 20})} />
      <input type="text" />
    </>,
  );
  const dot = document.querySelector<HTMLElement>(".grid-cursor-dot")!;
  fireEvent.pointerMove(document.body, {pointerType: "mouse", clientX: 30, clientY: 31});
  expect(dot.hidden).toBe(false);
  expect([dot.style.left, dot.style.top]).toEqual(["28px", "29px"]); // dots at 28 and 31, 29 and 32
  fireEvent.pointerMove(screen.getByRole("textbox"), {pointerType: "mouse", clientX: 30, clientY: 31});
  expect(dot.hidden).toBe(true);
});

test("gridDot: the nearest dot of the display's grid, as the globe steps it", () => {
  // a 2x screen, the pitch 3.2 px: 6 device px, a 3 px step
  const place = gridDot({pitch: 3.2, x: 10, y: 20}, 2);
  expect(place(14.4, 18)).toEqual([13, 17]);
  expect(place(14.6, 18.6)).toEqual([16, 20]);
});

test("scrollOnDots: the content moved by what the scroll is past a whole dot", () => {
  const box = document.createElement("div");
  box.scrollTop = 7.25; // a 2 px dot: shown at 8, 0.75 px down
  scrollOnDots(box, 2);
  expect(box.style.getPropertyValue("--scroll-off")).toBe("-0.75px");
});

test("haptic: vibrate where there is one; else a switch toggled (iOS) in a touch's event, its click no key's", () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), {vibrate}));
  haptic(15);
  expect(vibrate).toHaveBeenCalledWith(15);
  vi.unstubAllGlobals();

  const clicks = vi.fn();
  document.addEventListener("click", clicks);
  haptic(); // outside an event (the globe's frame): on the finger's next
  const toggle = document.querySelector<HTMLInputElement>("input[switch]")!;
  expect(toggle.checked).toBe(false);
  fireEvent.touchMove(document.body);
  expect(toggle.checked).toBe(true);
  fireEvent.touchMove(document.body); // once
  expect(toggle.checked).toBe(true);
  // in a touch's event (let go): at once
  document.body.addEventListener("touchend", () => haptic(), {once: true});
  fireEvent.touchEnd(document.body);
  expect(toggle.checked).toBe(false);
  expect(clicks).not.toHaveBeenCalled();
  document.removeEventListener("click", clicks);
});

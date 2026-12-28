// @vitest-environment jsdom
// The admin's stations: moved, then saved; the server faked (netlify/functions/adminStations.mts).

import {afterEach, beforeEach, expect, test, vi} from "vite-plus/test";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/preact";
import type {StoredStation} from "../types";
import {fillGap, moveToPreset} from "../../netlify/stations";
import {Stations} from "./Stations";

vi.mock("@api", () => ({}));

const station = (preset: number, name: string): StoredStation => ({
  preset,
  name,
  city: "Paris",
  continent: "Europe",
  website: "https://a.example",
  description: "A station.",
  url: "https://a.example/stream",
  lat: 1,
  lon: 1,
});

let list: StoredStation[];
beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(init.body as string) : null;
    if (init.method === "PUT") list = list.map(s => (s.preset === body.preset ? body : s));
    if (init.method === "PATCH")
      list = (body.fill ? fillGap(list, body.fill) : moveToPreset(list, body.from, body.to)) ?? list;
    if (init.method === "DELETE") list = list.filter(s => !url.endsWith(`=${s.preset}`));
    list = [...list].sort((a, b) => a.preset - b.preset);
    return Response.json(list);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const names = () => list.map(s => `${s.preset} ${s.name}`);
/** The page's rows as the server's list: its answer in. */
const settled = () => new Promise(resolve => setTimeout(resolve, 20));

test("moved up, then saved: it stays there", async () => {
  list = [station(1, "A"), station(2, "B"), station(3, "C")];
  render(<Stations />);
  fireEvent.click(await screen.findByText("C"));
  fireEvent.click(await screen.findByText("UP"));
  await waitFor(() => expect(names()).toEqual(["1 A", "2 C", "3 B"]));
  await settled();
  fireEvent.click(screen.getByText("SAVE"));
  await settled();
  expect(names()).toEqual(["1 A", "2 C", "3 B"]);
});

test("a gap before it filled, then saved: it stays there", async () => {
  list = [station(1, "A"), station(3, "C"), station(4, "D")];
  render(<Stations />);
  fireEvent.click(await screen.findByText("C"));
  fireEvent.click(screen.getByText("fill"));
  await waitFor(() => expect(names()).toEqual(["1 A", "2 C", "3 D"]));
  await settled();
  fireEvent.click(screen.getByText("SAVE"));
  await settled();
  expect(names()).toEqual(["1 A", "2 C", "3 D"]);
});

test("lat and lon typed a character at a time, negative and decimal; no number: not saved", async () => {
  list = [station(1, "A")];
  render(<Stations />);
  fireEvent.click(await screen.findByText("A"));
  const lat = await screen.findByLabelText<HTMLInputElement>("lat");
  for (const value of ["-", "-3", "-3.", "-3.0", "-3.05"]) {
    fireEvent.input(lat, {target: {value}});
    await settled();
    expect(lat.value).toBe(value);
  }
  fireEvent.input(screen.getByLabelText("lon"), {target: {value: "-"}});
  await settled();
  fireEvent.click(screen.getByText("SAVE"));
  await screen.findByText(/lat and lon are numbers/);
  expect(list[0].lat).toBe(1);
  fireEvent.input(screen.getByLabelText("lon"), {target: {value: ""}});
  await settled();
  fireEvent.click(screen.getByText("SAVE"));
  await waitFor(() => expect(list[0]).toMatchObject({lat: -3.05, lon: null}));
});

test("DELETE asks first", async () => {
  list = [station(1, "A"), station(2, "B")];
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  render(<Stations />);
  fireEvent.click(await screen.findByText("B"));
  fireEvent.click(await screen.findByText("DELETE"));
  await settled();
  expect(confirm).toHaveBeenCalledWith("Delete 02 B for good?");
  expect(names()).toEqual(["1 A", "2 B"]);
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByText("DELETE"));
  await waitFor(() => expect(names()).toEqual(["1 A"]));
});

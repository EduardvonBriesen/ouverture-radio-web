import {expect, test} from "vite-plus/test";
import {HERE_GONE_MS, MAX_SHOWN, asHandle, handleError, placed, shown, type Here} from "./listeners";

const at = (id: string, handle: string, station: string, ms: number): Here => ({id, handle, station, at: ms});

test("a handle: lower case, no @; short, plain characters, not a reserved word", () => {
  expect(asHandle(" @Ana_1 ")).toBe("ana_1");
  expect(handleError("ana_1")).toBe("");
  expect(handleError("a")).not.toBe("");
  expect(handleError("ana b")).not.toBe("");
  expect(handleError("x".repeat(21))).not.toBe("");
  expect(handleError("admin")).not.toBe("");
});

test("shown: not oneself, not the stale, each handle once on its device heard last, at most ten", () => {
  const now = 1e9;
  const entries = [
    at("a1", "ana", "FIP", now - 1000),
    at("a2", "ana", "NTS 1", now - 10), // her phone, later
    at("me", "me", "FIP", now),
    at("old", "kofi", "FIP", now - HERE_GONE_MS - 1),
  ];
  expect(shown(entries, "me", now)).toEqual([at("a2", "ana", "NTS 1", now - 10)]);
  const many = Array.from({length: 15}, (_, i) => at(`d${i}`, `u${i}`, "FIP", now - i));
  const ten = shown(many, "me", now);
  expect(ten).toHaveLength(MAX_SHOWN);
  expect(ten[0].handle).toBe("u0"); // newest first
});

test("placed: a device's entry replaced, removed when it stops, the stale dropped", () => {
  const now = 1e9;
  const entries = [at("a1", "ana", "FIP", now - 1000), at("old", "kofi", "FIP", now - HERE_GONE_MS - 1)];
  expect(placed(entries, at("a1", "ana", "NTS 1", now), now)).toEqual([at("a1", "ana", "NTS 1", now)]);
  expect(placed(entries, at("a1", "ana", "", now), now)).toEqual([]);
});

import {expect, test} from "vite-plus/test";
import {HERE_GONE_MS, MAX_SHOWN, asHandle, handleError, placed, shown, type Here} from "./listeners";

const at = (id: string, handle: string, station: string, ms: number, who = handle): Here => ({
  id,
  who,
  handle,
  station,
  at: ms,
});

test("a handle: no @, its capitals kept; short, plain characters, not a reserved word in any case", () => {
  expect(asHandle(" @Ana_1 ")).toBe("Ana_1");
  expect(handleError("Ana_1")).toBe("");
  expect(handleError("Admin")).toBe("that name is taken");
  // each a sentence's end: "Hi there a b, sorry but a name can only have letters, digits and _."
  expect(handleError("a b")).toBe("a name can only have letters, digits and _");
  expect(handleError("a")).toBe("that name is too short");
  expect(handleError("x".repeat(21))).toBe("that name is too long");
  expect(handleError("ana_1")).toBe("");
  expect(handleError("a")).not.toBe("");
  expect(handleError("ana b")).not.toBe("");
  expect(handleError("x".repeat(21))).not.toBe("");
  expect(handleError("admin")).not.toBe("");
});

test("shown: not oneself, not the stale, each listener once on their device heard last, the same handle twice, at most ten", () => {
  const now = 1e9;
  const entries = [
    at("a1", "ana", "FIP", now - 1000),
    at("a2", "ana", "NTS 1", now - 10), // her phone, later
    at("b1", "ana", "FM4", now - 20, "another"), // another ana
    at("me", "me", "FIP", now),
    at("old", "kofi", "FIP", now - HERE_GONE_MS - 1),
  ];
  expect(shown(entries, "me", now)).toEqual([
    at("a2", "ana", "NTS 1", now - 10),
    at("b1", "ana", "FM4", now - 20, "another"),
  ]);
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

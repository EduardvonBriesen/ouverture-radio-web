import {effect} from "@preact/signals";
import {expect, test} from "vite-plus/test";
import {store} from "./store";

test("a field read is followed: set, the reader runs again; another field, not", () => {
  const s = store({a: 1, b: "x"});
  const seen: number[] = [];
  effect(() => {
    seen.push(s.a);
  });
  s.a = 2;
  s.b = "y";
  expect(seen).toEqual([1, 2]);
  expect({...s}).toEqual({a: 2, b: "y"});
});

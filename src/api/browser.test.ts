// @vitest-environment jsdom
// The browser build's radio starts on the station in the address
// (?station=6), else on the first.

import {afterEach, expect, test, vi} from "vite-plus/test";
import type {State} from "../types";

async function firstState(search: string) {
  history.replaceState(null, "", `/${search}`);
  vi.resetModules();
  const {watchState} = await import("./browser");
  return new Promise<State>(resolve => {
    const watch = watchState(
      state => {
        watch.close();
        resolve(state);
      },
      () => {},
    );
  });
}

afterEach(() => history.replaceState(null, "", "/"));

test("the station in the address, else the first", async () => {
  expect((await firstState("?station=6")).preset).toBe(6);
  expect((await firstState("?station=99")).preset).toBe(1);
  expect((await firstState("")).preset).toBe(1);
});

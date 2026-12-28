// The functions that keep what matters, with Netlify's login and Blobs faked:
// only an admin changes the stations, and a user's devices saving at once
// lose nothing.

import {beforeEach, expect, test, vi} from "vite-plus/test";
import account from "./functions/account.mjs";
import adminStations from "./functions/adminStations.mjs";

let user: {id: string; roles?: string[]} | null;
vi.mock("@netlify/identity", () => ({getUser: async () => user}));

// one store, as Blobs: a write only if the entry is as it was read (its etag)
const blobs = vi.hoisted(() => ({
  kept: new Map<string, {data: unknown; etag: string}>(),
  /** what another device does between a read and the write after it, once */
  meanwhile: null as (() => void) | null,
}));
const put = (key: string, data: unknown) => blobs.kept.set(key, {data, etag: crypto.randomUUID()});
vi.mock("@netlify/blobs", () => ({
  getStore: () => ({
    get: async (key: string) => blobs.kept.get(key)?.data ?? null,
    getWithMetadata: async (key: string) => blobs.kept.get(key) ?? null,
    setJSON: async (key: string, data: unknown, {onlyIfMatch}: {onlyIfMatch?: string}) => {
      blobs.meanwhile?.();
      blobs.meanwhile = null;
      if (blobs.kept.get(key)?.etag !== onlyIfMatch) return {modified: false};
      put(key, data);
      return {modified: true};
    },
  }),
}));

beforeEach(() => {
  blobs.kept.clear();
  blobs.meanwhile = null;
});

const STATION = {
  preset: 1,
  name: "FIP",
  city: "Paris",
  continent: "Europe",
  website: "https://fip.fr",
  description: "A station.",
  url: "https://stream.fip.fr/fip",
  lat: 48.85,
  lon: 2.35,
};
const admin = (method: string, body?: object, query = "") =>
  adminStations(new Request(`http://x/api/admin/stations${query}`, {method, body: body && JSON.stringify(body)}));

test("the stations: changed by an admin only", async () => {
  put("list", [STATION]);
  for (user of [null, {id: "u"}, {id: "u", roles: ["editor"]}]) {
    expect((await admin("GET")).status).toBe(403);
    expect((await admin("PUT", {...STATION, name: "Mine"})).status).toBe(403);
    expect((await admin("PATCH", {from: 1, to: 2})).status).toBe(403);
    expect((await admin("DELETE", undefined, "?preset=1")).status).toBe(403);
  }
  expect(blobs.kept.get("list")!.data).toEqual([STATION]);

  user = {id: "u", roles: ["admin"]};
  expect((await admin("PUT", {...STATION, name: "FIP Paris"})).status).toBe(200);
  expect(blobs.kept.get("list")!.data).toEqual([{...STATION, name: "FIP Paris"}]);
});

const note = (id: string) => ({id, time: "2026-01-01T00:00:00.000Z", title: id, station: "FIP"});
const save = (changes: object) =>
  account(
    new Request("http://x/api/account", {method: "PUT", body: JSON.stringify({notes: [], removed: [], ...changes})}),
  );

test("the account: two devices saving at once, both kept; each user their own", async () => {
  user = null;
  expect((await save({notes: [note("a")]})).status).toBe(401);
  expect(blobs.kept.size).toBe(0);

  user = {id: "ana"};
  await save({notes: [note("a")], played: {FIP: 1000}});
  const before = blobs.kept.get("ana")!.data as {notes: object[]};
  blobs.meanwhile = () => put("ana", {...before, notes: [...before.notes, note("phone")]});
  const book = await (await save({notes: [note("laptop")], played: {FIP: 500}})).json();
  expect(book.notes.map((n: {id: string}) => n.id).sort()).toEqual(["a", "laptop", "phone"]);
  expect(book.played).toEqual({FIP: 1500}); // tried twice, added once
  expect(blobs.kept.get("ana")!.data).toEqual(book);

  user = {id: "ben"};
  expect((await (await save({})).json()).notes).toEqual([]);
});

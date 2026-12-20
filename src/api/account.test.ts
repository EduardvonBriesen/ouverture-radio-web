// @vitest-environment jsdom
// The account (account.ts, through browser.ts): signed in, the browser build sends the notes, favorites and settings changed
// here and takes every device's back.

import {expect, test, vi} from "vite-plus/test";
import {EMPTY, addedUp, combine, starred, type Book, type Changes} from "../lib/sync";

let user: object | null = {id: "u"};
let authChange: (event: string, user: object | null) => void = () => {};
vi.mock("@netlify/identity", () => ({
  getUser: async () => user,
  handleAuthCallback: async () => null,
  onAuthChange: (callback: typeof authChange) => {
    authChange = callback;
    return () => {};
  },
  refreshSession: async () => null,
}));

test("the changes sent, the other devices' back, a removal kept", async () => {
  const other = {id: "o", time: "2020-01-01T00:00:00.000Z", title: "Other - Song", station: "S"};
  // another device's: a note, a favorite, the service
  let kept: Book = {
    ...EMPTY,
    notes: [other],
    favorites: ["Elsewhere FM"],
    settings: {service: "apple"},
    played: {FIP: 5000},
  };
  const sent: Changes[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const changes: Changes = JSON.parse(init.body as string);
    sent.push(changes);
    const removed = [...new Set([...kept.removed, ...changes.removed])];
    kept = {
      notes: combine(kept.notes, changes.notes, removed),
      removed,
      favorites: starred(kept.favorites, changes.favorites),
      settings: {...kept.settings, ...changes.settings},
      played: addedUp(kept.played, changes.played),
    }; // as netlify/functions/account.mts
    return Response.json(kept);
  });
  const api = await import("./browser");
  // signed in: catching up
  await vi.waitFor(async () => expect(await api.fetchSettings()).toEqual({service: "apple"}));
  expect(sent).toHaveLength(1);

  const [mine] = (await api.changeNotes({add: {title: "Mine - Song", station: "NOWHERE"}}))!;
  await vi.waitFor(async () => expect((await api.fetchNotes()).map(n => n.id)).toEqual([mine.id, "o"]));
  expect(sent.at(-1)!.notes.map(n => n.id)).toEqual([mine.id]);

  await api.changeNotes({remove: "o"});
  await vi.waitFor(() => expect(sent.at(-1)!.removed).toEqual(["o"]));
  expect((await api.fetchNotes()).map(n => n.id)).toEqual([mine.id]);

  const first = (await api.fetchStations())[0];
  await api.sendCommand(`favorite ${first.preset}`);
  await api.changeSettings({service: "spotify"});
  await vi.waitFor(() => expect(kept.settings).toEqual({service: "spotify"}));
  expect(kept.favorites).toEqual(["Elsewhere FM", first.name]);
  expect((await api.fetchStations()).find(s => s.favorite)?.name).toBe(first.name);

  // play time: what was heard here added to the other devices', sent once
  const played = await import("../lib/played");
  const {sync} = await import("./account");
  expect(played.playedMs("FIP")).toBe(5000);
  played.addPlayed("FIP", 1000);
  expect(played.playedMs("FIP")).toBe(6000);
  await sync();
  expect(sent.at(-1)!.played).toEqual({FIP: 1000});
  expect(kept.played).toEqual({FIP: 6000});
  await sync();
  expect(sent.at(-1)!.played).toEqual({}); // not sent twice
  expect(played.playedMs("FIP")).toBe(6000);
});

test("logged in, the account with no handle: one asked for", async () => {
  vi.resetModules();
  localStorage.clear();
  user = null; // signed out at first
  vi.stubGlobal("fetch", async () => Response.json({...EMPTY, settings: {service: "apple"}}));
  await import("./browser");
  const {handleWanted} = await import("./invite");
  await new Promise(resolve => setTimeout(resolve));
  expect(handleWanted.value).toBe(false);
  authChange("login", {id: "u"});
  await vi.waitFor(() => expect(handleWanted.value).toBe(true));
});

// @vitest-environment jsdom
// Signed in, the browser build sends the notes changed and removed here and
// takes every device's back.

import {expect, test, vi} from "vite-plus/test";
import type {Book} from "../lib/sync";

vi.mock("@netlify/identity", () => ({
  getUser: async () => ({id: "u"}),
  handleAuthCallback: async () => null,
  onAuthChange: () => () => {},
  refreshSession: async () => null,
}));

test("the changes sent, the other devices' notes back, a removal kept", async () => {
  const other = {id: "o", time: "2020-01-01T00:00:00.000Z", title: "Other - Song", station: "S"};
  const sent: Book[] = [];
  let kept: Book = {notes: [other], removed: []};
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const book: Book = JSON.parse(init.body as string);
    sent.push(book);
    const gone = new Set([...kept.removed, ...book.removed]);
    kept = {
      notes: [...kept.notes.filter(n => !book.notes.some(m => m.id === n.id)), ...book.notes].filter(
        n => !gone.has(n.id),
      ),
      removed: [...gone],
    };
    return Response.json(kept);
  });
  const api = await import("./browser");
  await vi.waitFor(() => expect(sent).toHaveLength(1)); // signed in: catching up

  const [mine] = (await api.changeNotes({add: {title: "Mine - Song", station: "NOWHERE"}}))!;
  await vi.waitFor(async () => expect((await api.fetchNotes()).map(n => n.id)).toEqual([mine.id, "o"]));
  expect(sent.at(-1)!.notes.map(n => n.id)).toEqual([mine.id]);

  await api.changeNotes({remove: "o"});
  await vi.waitFor(() => expect(sent.at(-1)!.removed).toEqual(["o"]));
  expect((await api.fetchNotes()).map(n => n.id)).toEqual([mine.id]);
});

// The browser build's account: a signed-in user's (Netlify Identity) notes,
// favorite stations, settings and play time, kept in Netlify Blobs under the user's id,
// the same on every device signed in.
//
//   PUT /api/account body: {"notes": [the notes changed here], "removed": [ids],
//                           "favorites": {"FIP": true, "NTS 1": false}, "settings": {"service": "spotify"},
//                           "played": {"FIP": 60000}} (ms heard there since it last sent)
//   200 {"notes": [all, newest first], "removed": [every id removed],
//        "favorites": ["FIP"], "settings": {"service": "spotify"}, "played": {"FIP": 3600000}}
//   (nothing changed: what is kept, for a device to catch up)
//   401: not signed in

import {getStore} from "@netlify/blobs";
import {getUser} from "@netlify/identity";
import {EMPTY, addedUp, combine, starred, type Book} from "../../src/lib/sync";
import {MAX_BODY, MAX_FAVORITES, MAX_NOTES, parse} from "../account";

export default async (req: Request): Promise<Response> => {
  if (req.method !== "PUT") return new Response("PUT only", {status: 405});
  const user = await getUser();
  if (!user) return new Response("not signed in", {status: 401});
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("too long", {status: 413});
  const text = await req.text();
  if (text.length > MAX_BODY) return new Response("too long", {status: 413});
  const sent = parse(text);
  if (!sent) return new Response("not notes", {status: 400});

  // strong: read right after another device wrote (it says so on the live channel), not a copy up to a minute old
  const store = getStore({name: "account", consistency: "strong"});
  // read, change, write only if no other device wrote meanwhile: else again
  for (let tries = 0; tries < 5; tries++) {
    const kept = await store.getWithMetadata(user.id, {type: "json"});
    const book: Book = {...EMPTY, ...kept?.data}; // kept before favorites and settings: none
    const nothing = !sent.notes.length && !sent.removed.length && !Object.keys(sent.favorites).length;
    if (nothing && !Object.keys(sent.settings).length && !Object.keys(sent.played).length)
      return Response.json(book, {headers: {"Cache-Control": "no-store"}});
    const removed = [...new Set([...book.removed, ...sent.removed])].slice(-MAX_NOTES);
    const next: Book = {
      notes: combine(book.notes, sent.notes, removed).slice(0, MAX_NOTES),
      removed,
      favorites: starred(book.favorites, sent.favorites).slice(0, MAX_FAVORITES),
      settings: {...book.settings, ...sent.settings},
      // shortcut: past MAX_FAVORITES names, the newest dropped; enough for one station list
      played: Object.fromEntries(Object.entries(addedUp(book.played, sent.played)).slice(0, MAX_FAVORITES)),
    };
    const {modified} = await store.setJSON(user.id, next, kept ? {onlyIfMatch: kept.etag} : {onlyIfNew: true});
    if (modified) return Response.json(next, {headers: {"Cache-Control": "no-store"}});
  }
  return new Response("busy, again later", {status: 409});
};

// a device syncs when a note changes and when the page is shown: 60 a minute
// a user's address leaves room for a few, not for a script (429 past it)
export const config = {
  path: "/api/account",
  rateLimit: {windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

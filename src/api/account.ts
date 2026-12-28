// The browser build's account (browser.ts keeps the notes, favorites and
// settings in this browser): signed in (Netlify Identity, config/Account.tsx),
// what changed here (the notes changed and removed, the stations starred or
// not, the settings, the time heard: lib/played.ts) goes to the user's (netlify/functions/account.mts), and
// theirs comes back: the same on every device. Kept until sent (offline, the
// page left).

import {getUser, handleAuthCallback, onAuthChange, refreshSession} from "@netlify/identity";
import {handleWanted, invite} from "./invite";
import {accountChanged, hooks, startLive, stopLive} from "./live";
import {playedSent, playedUnsent} from "../lib/played";
import {combine, starred, type Changes, type Book} from "../lib/sync";
import {load} from "../lib/stored";
import type {Note, Settings} from "../types";

const CHANGED_KEY = "radio-web-notes-changed";
const REMOVED_KEY = "radio-web-notes-removed";
const STARRED_KEY = "radio-web-favorites-changed";
const SETTINGS_CHANGED_KEY = "radio-web-settings-changed";
const ACCOUNT_KEY = "radio-web-account"; // the id of the user whose notes, favorites and settings are here

/** What this browser keeps (browser.ts). */
export interface Local {
  notes: Note[];
  favorites: Set<string>;
  settings: Settings;
}

const loadUnsent = () => ({
  notes: new Set<string>(load<string[]>(CHANGED_KEY, [])), // the ids of the notes changed
  removed: new Set<string>(load<string[]>(REMOVED_KEY, [])),
  starred: load<Record<string, boolean>>(STARRED_KEY, {}),
  settings: load<Settings>(SETTINGS_CHANGED_KEY, {}),
});
/** What changed here and is not sent yet; browser.ts adds to it, keepUnsent() keeps it. */
export const unsent = loadUnsent();
// another tab changed it: kept with this one's, not written over
addEventListener("storage", ({key}) => {
  if ([CHANGED_KEY, REMOVED_KEY, STARRED_KEY, SETTINGS_CHANGED_KEY].includes(key!)) Object.assign(unsent, loadUnsent());
});

/** What is not sent yet, kept for when it can be. */
export function keepUnsent() {
  localStorage.setItem(CHANGED_KEY, JSON.stringify([...unsent.notes]));
  localStorage.setItem(REMOVED_KEY, JSON.stringify([...unsent.removed]));
  localStorage.setItem(STARRED_KEY, JSON.stringify(unsent.starred));
  localStorage.setItem(SETTINGS_CHANGED_KEY, JSON.stringify(unsent.settings));
}

const PLAYED_SYNC_MS = 60_000; // the time heard, sent this often while it plays

// @netlify/identity's getUser() treats its own "nf_jwt" cookie as the source
// of truth: if that cookie is gone it wipes the still-good session kept in
// localStorage ("gotrue.user") and reports signed out. Mobile Safari evicts
// that cookie (no Max-Age: it's session-only) far more often than it clears
// localStorage, so a backgrounded/relaunched tab loses the login for no real
// reason. Re-plant the cookies from localStorage first so getUser() finds
// them and keeps the session; a token that's actually expired still gets
// caught later by the 401 + refreshSession() retry in sync().
function repairAuthCookie() {
  if (document.cookie.includes("nf_jwt=")) return;
  let stored: {token?: {access_token?: string; refresh_token?: string}} | null = null;
  try {
    stored = JSON.parse(localStorage.getItem("gotrue.user") ?? "null");
  } catch {
    return;
  }
  const {access_token, refresh_token} = stored?.token ?? {};
  if (!access_token) return;
  document.cookie = `nf_jwt=${encodeURIComponent(access_token)}; path=/; secure; samesite=lax`;
  if (refresh_token) document.cookie = `nf_refresh=${encodeURIComponent(refresh_token)}; path=/; secure; samesite=lax`;
}

let local: () => Local = () => ({notes: [], favorites: new Set(), settings: {}});
let take: (kept: Local) => void = () => {};
let account = ""; // the id of the user signed in, "" none
let syncing = false,
  again = false;

/** What changed here to the user's, and theirs back with what changed here
 * meanwhile, to `take`. One at a time; a change meanwhile, again after. Failed
 * (offline), the changes stay to go with the next. Signed out: nothing. */
export async function sync() {
  if (!account) return;
  if (syncing) return void (again = true);
  syncing = true;
  const whose = account;
  const sent = local().notes.filter(n => unsent.notes.has(n.id));
  const sentAs = new Map(sent.map(n => [n.id, JSON.stringify(n)])); // notes are edited in place
  const gone = [...unsent.removed];
  const stars = {...unsent.starred},
    chosen = {...unsent.settings};
  const heard = {...playedUnsent.value};
  const body: Changes = {notes: sent, removed: gone, favorites: stars, settings: chosen, played: heard};
  const put = () => fetch("api/account", {method: "PUT", body: JSON.stringify(body)});
  try {
    let response = await put();
    if (response.status === 401 && (await refreshSession().catch(() => null))) response = await put(); // the token had expired (a phone asleep)
    const book: Book | null = response.ok ? await response.json() : null;
    if (account && account !== whose) {
      again = true; // another user signed in meanwhile: not theirs
    } else if (book) {
      // what was sent is kept there; what changed meanwhile goes next
      const {notes} = local();
      for (const n of notes) if (sentAs.get(n.id) === JSON.stringify(n)) unsent.notes.delete(n.id);
      for (const id of gone) unsent.removed.delete(id);
      for (const [name, on] of Object.entries(stars)) if (unsent.starred[name] === on) delete unsent.starred[name];
      for (const [key, value] of Object.entries(chosen) as [keyof Settings, string][])
        if (unsent.settings[key] === value) delete unsent.settings[key];
      keepUnsent();
      if (book.played) playedSent(heard, book.played); // none: a function from before, the time kept to send
      // play time alone: the others take it when they next sync, not told now (each minute of every device)
      if (sent.length || gone.length || Object.keys(stars).length || Object.keys(chosen).length) accountChanged();
      take({
        notes: combine(
          book.notes,
          notes.filter(n => unsent.notes.has(n.id)),
          [...book.removed, ...unsent.removed],
        ),
        favorites: new Set(starred(book.favorites, unsent.starred)),
        settings: {...book.settings, ...unsent.settings},
      });
    } else console.warn("account: HTTP", response.status);
  } catch (error) {
    console.warn("account:", error);
  }
  syncing = false;
  if (again) {
    again = false;
    void sync();
  }
}

// logged in the first time here: this browser's notes and favorites join the
// user's, its settings (if chosen) over theirs (the handle too). Only then:
// on a reload what is here may be older than the account's, and what changed
// here is in `unsent` anyway. Signed out, they stay here (and
// with a handle, this browser is on the listeners' channel)
async function signIn(user: {id: string} | null, loggedIn = false) {
  const id = user?.id ?? "";
  if (account === id) {
    if (!user) joinAsGuest(); // signed out from the start: a handle, maybe
    return;
  }
  account = id;
  stopLive(); // off the user's channel, signed out; off a guest's, signed in
  if (!user) return joinAsGuest();
  const before = localStorage.getItem(ACCOUNT_KEY);
  if (before && before !== id) forget();
  else if (loggedIn && !before) {
    const {notes, favorites, settings} = local();
    for (const n of notes) unsent.notes.add(n.id);
    for (const name of favorites) unsent.starred[name] = true;
    Object.assign(unsent.settings, settings);
    keepUnsent();
  }
  localStorage.setItem(ACCOUNT_KEY, id);
  void startLive(); // the user's other devices (live.ts)
  await sync();
  if (loggedIn && !local().settings.handle) handleWanted.value = true; // the account's settings here by now
}

/** Another user's, logged in here before: out of this browser, not into the account of the one signed in now. */
function forget() {
  unsent.notes.clear();
  unsent.removed.clear();
  unsent.starred = {};
  unsent.settings = {};
  keepUnsent();
  playedSent(playedUnsent.value, {});
  take({notes: [], favorites: new Set(), settings: {}});
}

/** Signed out, with a handle (a setting: api/listeners.ts): on the listeners'
 * channel, seen on the others' maps and seeing them. */
export function joinAsGuest() {
  if (!account && local().settings.handle) void startLive(true);
}

/** Signed in, kept in step with the user's: `get` what this browser keeps,
 * `put` the user's (with what changed here meanwhile) when it comes. */
export function startAccount(get: () => Local, put: (kept: Local) => void) {
  local = get;
  take = put;
  hooks.notes = () => void sync(); // another device changed the account: now, not when shown again
  onAuthChange((event, user) => void signIn(user, event === "login"));
  // the invitation's link (#invite_token=...): a password chosen
  // (config/Account.tsx Join). Out of the address now, before radio.ts (it
  // imports this) reads the view from it
  const token = new URLSearchParams(location.hash.slice(1)).get("invite_token");
  if (token) {
    invite.value = token;
    history.replaceState(null, "", "#config");
  }
  // the link in a confirmation's email lands here (#confirmation_token=...): signed in
  repairAuthCookie();
  void handleAuthCallback()
    .catch(error => console.warn("sign in:", error))
    .then(getUser)
    .then(user => signIn(user));
  // back on the page: what the other devices changed meanwhile; leaving it: the time heard
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") repairAuthCookie();
    void sync();
  });
  setInterval(() => {
    if (Object.keys(playedUnsent.value).length) void sync();
  }, PLAYED_SYNC_MS);
}

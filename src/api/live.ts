// The live channel (the browser build, signed in): every device of the user's,
// browsers and the Ouverture's Pi, on one Ably channel (account:<user id>, its
// token from netlify/functions/live.mts). Each says what it plays (device: on
// start, on each change, every minute), answers a newcomer's hello, and acts on
// the commands sent to it (cmd); a device that sent its notes, favorites or
// settings to the account says so (notes), and the others fetch them at once
// (account.ts). The page controls one of them, `live.target`:
// itself, or another, whose state it shows and whose keys it presses
// (browser.ts). Listened to with the browser's EventSource (Ably's SSE),
// sent with fetch: no SDK. The listeners channel too: who listens where, for
// the map (listeners.ts). A guest with a handle (signed out): on the
// listeners' alone, no channel of its own, no devices (live.account false).

import {store} from "../lib/store";
import {load} from "../lib/stored";
import {LISTENERS} from "../lib/listeners";
import {receiveHere, startListeners, stopListeners, syncListeners} from "./listeners";
import type {State} from "../types";

const ABLY = "https://main.realtime.ably.net";
const ID_KEY = "radio-web-device";
const TARGET_KEY = "radio-web-target";
export const BEAT_MS = 60000; // a device says it is there this often
export const GONE_MS = 90000; // silent this long: gone
const RETRY_MS = 5000; // the stream lost: again after
const RENEW_MS = 5 * 60000; // the token renewed this long before it ends
export const FOLLOW_MS = 2000; // after joining: the others' answers to the hello in, the one playing followed

/** What a device shows of itself: what the display and the keys need. */
export type Shared = Pick<State, "source" | "preset" | "on" | "playing" | "airplay" | "title" | "muted" | "volume">;

export interface Device {
  id: string;
  name: string;
  state: Shared;
  at: number; // last heard, ms
}

export type Message =
  | {type: "device"; from: string; name: string; state: Shared; nets?: string[]}
  | {type: "hello"; from: string}
  | {type: "bye"; from: string}
  | {type: "notes"; from: string}
  | {type: "cmd"; from: string; to: string; cmd: string};

/** "This device", as a target: this page plays itself. */
export const SELF = "";

let id = "";
/** This browser's id on the channel, kept: the same device after a reload. Made
 * when first needed (nothing at import: the Pi's page imports this too, on
 * http, where crypto.randomUUID is not). */
export function selfId() {
  id ||= load<string>(ID_KEY, "");
  if (!id) {
    id = `b-${[...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, "0")).join("")}`;
    localStorage.setItem(ID_KEY, JSON.stringify(id));
  }
  return id;
}

/** The other devices heard (not this one), and the one this page controls. */
export const live = store({
  devices: [] as Device[],
  target: load<string>(TARGET_KEY, SELF),
  on: false,
  account: false, // signed in: the user's channel too (else a guest's: the listeners' alone)
});

/** What browser.ts gives: this browser's state, a command run here, the page
 * shown again (a device changed), the playback moved (Devices.tsx); and
 * account.ts: the account fetched again (another device changed it). */
export const hooks = {
  notes: () => {},
  share: (): Shared | null => null,
  run: (_cmd: string) => {},
  shown: () => {},
  move: (_to: string) => {},
};

export const deviceOf = (id: string) => live.devices.find(d => d.id === id);

/** The device this page controls, when it is another one and it is there. */
export const remote = () => (live.target !== SELF && deviceOf(live.target)) || null;

export function setTarget(id: string) {
  live.target = id;
  localStorage.setItem(TARGET_KEY, JSON.stringify(id));
}

/** A device chosen in the config: the playback moves there (browser.ts). */
export const choose = (id: string) => hooks.move(id);

/** "Mac", "iPhone": what the other devices call this one, its device's name
 * (the browser's only where the device says none). */
export function deviceName(ua = navigator.userAgent): string {
  const system = [
    ["iPhone", /iPhone/],
    ["iPad", /iPad/],
    ["Android", /Android/],
    ["Mac", /Mac OS/],
    ["Windows", /Windows/],
    ["Linux", /Linux/],
  ].find(([, re]) => (re as RegExp).test(ua))?.[0] as string | undefined;
  if (system) return system;
  return /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
}

/** A message from the channel: the devices kept, a command for this one run. */
export function receive(m: Message, now = Date.now()) {
  if ((m as {type?: string})?.type === "here") return receiveHere(m); // the listeners channel's
  if (!m || typeof m !== "object" || typeof m.from !== "string" || m.from === selfId()) return; // its own, back
  if (m.type === "device") {
    // one that says its networks (the Ouverture): listed only on one of them, as a remote in the room
    if (Array.isArray(m.nets) && !m.nets.includes(net)) return drop(d => d.id === m.from);
    const device: Device = {id: m.from, name: String(m.name).slice(0, 60), state: m.state, at: now};
    live.devices = [...live.devices.filter(d => d.id !== m.from), device].sort((a, b) => a.name.localeCompare(b.name));
    if (live.target === m.from) hooks.shown();
  } else if (m.type === "hello") {
    announce(true);
  } else if (m.type === "notes") {
    hooks.notes();
  } else if (m.type === "bye") {
    drop(d => d.id === m.from);
  } else if (m.type === "cmd" && m.to === selfId() && typeof m.cmd === "string") {
    hooks.run(m.cmd);
  }
}

/** Just joined, this browser not playing, controlling itself (or one not
 * there): the one device playing, if there is just one, is the one the page
 * controls, as walking into the room where the radio plays. Two or more
 * playing: this one still, to choose. */
export function follow() {
  if (hooks.share()?.playing || (live.target !== SELF && deviceOf(live.target))) return;
  const playing = live.devices.filter(d => d.state.playing);
  if (playing.length !== 1) return;
  setTarget(playing[0].id);
  hooks.shown();
}

/** The devices silent too long, gone; the one controlled among them: this one again. */
export function prune(now = Date.now()) {
  drop(d => now - d.at > GONE_MS);
}

function drop(gone: (d: Device) => boolean) {
  const left = live.devices.filter(d => !gone(d));
  if (left.length === live.devices.length) return;
  const lost = live.target !== SELF && !left.some(d => d.id === live.target);
  live.devices = left;
  if (lost) setTarget(SELF);
  if (lost) hooks.shown();
}

// the connection: one at a time, signed in
let channel = "",
  token = "",
  net = "", // this browser's network, hashed (netlify/live.ts netOf)
  stream: EventSource | null = null,
  renew = 0,
  retry = 0,
  beat = 0,
  sent = "";

/** Signed in: on the user's channel (account.ts); a guest (`guest`): the listeners' alone. */
export async function startLive(guest = false) {
  if (live.on) return;
  live.on = true;
  live.account = !guest;
  addEventListener("pagehide", bye);
  beat = window.setInterval(() => {
    prune();
    announce(true);
  }, BEAT_MS);
  setTimeout(follow, FOLLOW_MS);
  void startListeners(selfId());
  // the device controlled not heard from soon after: this one
  setTimeout(() => {
    if (live.target !== SELF && !deviceOf(live.target)) setTarget(SELF);
  }, 10000);
  await connect();
}

/** Signed out: off it, the devices forgotten, this one controlled. */
export function stopLive() {
  if (!live.on) return;
  bye();
  stopListeners();
  live.on = false;
  live.account = false;
  removeEventListener("pagehide", bye);
  stream?.close();
  stream = null;
  clearTimeout(renew);
  clearTimeout(retry);
  clearInterval(beat);
  live.devices = [];
  setTarget(SELF);
  hooks.shown();
}

async function connect() {
  stream?.close();
  stream = null;
  clearTimeout(renew);
  if (!live.on) return;
  try {
    const response = await fetch(`api/live?device=${selfId()}`, {cache: "no-store"});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const got: {token: string; expires: number; channel: string; net?: string} = await response.json();
    ({token, channel} = got);
    net = got.net ?? "";
    if (!live.on) return;
    const at = `${ABLY}/sse?v=1.2&enveloped=false&channels=${encodeURIComponent(channel ? `${channel},${LISTENERS}` : LISTENERS)}&accessToken=${encodeURIComponent(token)}`;
    stream = new EventSource(at);
    stream.onopen = () => {
      sent = "";
      void publish({type: "hello", from: selfId()});
      announce(true);
      void syncListeners(); // a "here" message lost in the gap, missed for good otherwise
    };
    stream.onmessage = event => {
      try {
        receive(unwrap(JSON.parse(event.data)));
      } catch {
        // not a message of ours
      }
    };
    // lost, or the token ended: a new token, a new stream (EventSource would retry with the old one)
    stream.onerror = () => again();
    renew = window.setTimeout(connect, Math.max(RETRY_MS, got.expires - Date.now() - RENEW_MS));
  } catch (error) {
    console.warn("live:", error);
    again();
  }
}

function again() {
  stream?.close();
  stream = null;
  clearTimeout(retry);
  if (live.on) retry = window.setTimeout(connect, RETRY_MS);
}

/** Ably's message, with its envelope or without: what was published. */
export function unwrap(data: unknown): Message {
  const m = data as Record<string, unknown>;
  if (m && typeof m === "object" && !("type" in m) && "data" in m)
    return (typeof m.data === "string" ? JSON.parse(m.data) : m.data) as Message;
  return data as Message;
}

// a channel in the page in Ably's place: the mock devices' (mockDevices.ts, `pnpm run dev`, ?devices)
let local: ((m: Message) => void) | null = null;

/** On a channel in the page, not Ably's: what this page says goes to `deliver`
 * (the mock devices), what they say comes in by receive(). */
export function localChannel(deliver: (m: Message) => void) {
  local = deliver;
  live.on = true;
  announce(true);
  setTimeout(follow, FOLLOW_MS);
}

async function publish(m: Message, keepalive = false) {
  if (local) return local(m);
  if (!token || !channel) return;
  try {
    const response = await fetch(`${ABLY}/channels/${encodeURIComponent(channel)}/messages`, {
      method: "POST",
      headers: {"Content-Type": "application/json", Authorization: `Bearer ${btoa(token)}`},
      body: JSON.stringify({name: m.type, data: m}),
      keepalive,
    });
    if (!response.ok) console.warn("live: HTTP", response.status);
  } catch (error) {
    console.warn("live:", error);
  }
}

/** This browser's state to the others: when it changed, or `always` (the beat, a hello). */
export function announce(always = false) {
  const state = hooks.share();
  if (!live.on || !state) return;
  const now = JSON.stringify(state);
  if (!always && now === sent) return;
  sent = now;
  void publish({type: "device", from: selfId(), name: deviceName(), state});
}

/** The account changed from here (notes, favorites, settings sent): the others fetch it. */
export function accountChanged() {
  void publish({type: "notes", from: selfId()});
}

/** A command to another device. */
export function sendTo(id: string, cmd: string) {
  void publish({type: "cmd", from: selfId(), to: id, cmd});
}

function bye() {
  void publish({type: "bye", from: selfId()}, true);
}

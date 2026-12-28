// @vitest-environment jsdom
// The live channel's devices: kept as heard, a command run only by the one
// it is for, the silent dropped (the one controlled: this one again).

import {beforeEach, expect, test, vi} from "vite-plus/test";
import {
  GONE_MS,
  SELF,
  deviceName,
  follow,
  hooks,
  live,
  prune,
  receive,
  selfId,
  setTarget,
  startLive,
  stopLive,
  unwrap,
  type Message,
  type Shared,
} from "./live";

const state: Shared = {source: "SAT", preset: 7, on: true, playing: true, airplay: false, title: "", muted: false};

beforeEach(() => {
  live.devices = [];
  setTarget(SELF);
  hooks.run = vi.fn();
  hooks.shown = vi.fn();
});

test("a device heard is kept, and heard again replaced; its own messages back ignored", () => {
  receive({type: "device", from: "pi", name: "Ouverture", state}, 1000);
  receive({type: "device", from: "pi", name: "Ouverture", state: {...state, preset: 8}}, 2000);
  receive({type: "device", from: selfId(), name: "me", state}, 2000);
  expect(live.devices).toEqual([{id: "pi", name: "Ouverture", state: {...state, preset: 8}, at: 2000}]);
});

test("a device is listed whatever network it says it is on (the Ouverture still sends them)", () => {
  receive({type: "device", from: "pi", name: "Ouverture", state, nets: ["elsewhere"]} as Message, 1000);
  expect(live.devices.map(d => d.id)).toEqual(["pi"]);
});

test("a command is run only by the device it is sent to", () => {
  receive({type: "cmd", from: "phone", to: "pi", cmd: "pause"});
  expect(hooks.run).not.toHaveBeenCalled();
  receive({type: "cmd", from: "phone", to: selfId(), cmd: "pause"});
  expect(hooks.run).toHaveBeenCalledWith("pause");
});

test("the device controlled, changed: shown again; gone silent: this one controlled again", () => {
  receive({type: "device", from: "pi", name: "Ouverture", state}, 0);
  setTarget("pi");
  receive({type: "device", from: "pi", name: "Ouverture", state}, 1000);
  expect(hooks.shown).toHaveBeenCalledTimes(1);
  prune(1000 + GONE_MS - 1);
  expect(live.target).toBe("pi");
  prune(1000 + GONE_MS + 1);
  expect(live.devices).toEqual([]);
  expect(live.target).toBe(SELF);
});

test("another device changed the account: fetched again", () => {
  hooks.notes = vi.fn();
  receive({type: "notes", from: "pi"});
  expect(hooks.notes).toHaveBeenCalledTimes(1);
});

test("just joined, not playing here: the one device playing followed; two playing, or playing here: not", () => {
  const idle = {...state, playing: false};
  hooks.share = () => idle;
  receive({type: "device", from: "pi", name: "Ouverture", state});
  receive({type: "device", from: "phone", name: "iPhone", state: idle});
  follow();
  expect(live.target).toBe("pi");
  expect(hooks.shown).toHaveBeenCalled();

  setTarget(SELF);
  receive({type: "device", from: "phone", name: "iPhone", state});
  follow();
  expect(live.target).toBe(SELF); // two playing: chosen by hand

  receive({type: "device", from: "phone", name: "iPhone", state: idle});
  hooks.share = () => state;
  follow();
  expect(live.target).toBe(SELF); // playing here: stays
});

test("a device chosen before and there: kept, not followed away from", () => {
  hooks.share = () => ({...state, playing: false});
  receive({type: "device", from: "pi", name: "Ouverture", state});
  receive({type: "device", from: "phone", name: "iPhone", state: {...state, playing: false}});
  setTarget("phone");
  follow();
  expect(live.target).toBe("phone");
});

test("a bye: gone at once", () => {
  receive({type: "device", from: "pi", name: "Ouverture", state});
  receive({type: "bye", from: "pi"});
  expect(live.devices).toEqual([]);
});

test("this browser's id: made once, kept", () => {
  expect(selfId()).toMatch(/^b-[0-9a-f]{8}$/);
  expect(selfId()).toBe(selfId());
});

test("a message with Ably's envelope or without", () => {
  const m = {type: "hello", from: "pi"};
  expect(unwrap(m)).toEqual(m);
  expect(unwrap({id: "x", name: "hello", data: JSON.stringify(m)})).toEqual(m);
  expect(unwrap({id: "x", name: "hello", data: m})).toEqual(m);
});

test("a browser's name: its device's, from its user agent", () => {
  const mac =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  const android =
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
  expect(deviceName(mac)).toBe("Mac");
  expect(deviceName(android)).toBe("Android");
});

test("connecting twice at once (the network slow): one stream, the last one's", async () => {
  const answers: ((response: Response) => void)[] = [];
  vi.stubGlobal("fetch", (url: string) =>
    url.startsWith("api/live")
      ? new Promise<Response>(resolve => answers.push(resolve))
      : Promise.resolve(new Response("", {status: 503})),
  );
  const streams: string[] = [];
  vi.stubGlobal(
    "EventSource",
    class {
      constructor(url: string) {
        streams.push(url);
      }
      close() {}
    },
  );
  const token = (token: string) => Response.json({token, expires: Date.now() + 3600000, channel: "account:u"});
  void startLive(true);
  stopLive();
  void startLive();
  answers[1](token("new"));
  answers[0](token("old"));
  await vi.waitFor(() => expect(streams).toHaveLength(1));
  await new Promise(resolve => setTimeout(resolve));
  expect(streams).toHaveLength(1);
  expect(streams[0]).toContain("accessToken=new");
  stopLive();
  vi.unstubAllGlobals();
});

// Mock devices for `pnpm run dev` (?devices; browser.ts imports this only in
// dev): an Ouverture and an iPhone on a channel in the page (live.ts's
// localChannel), there being no account in dev. They act on the commands as
// the real ones do: play, pause, next and prev, the volume, mute, standby. The
// Ouverture, as the Pi: off the radio's source (standby) it says bye, and comes
// back after OFF_MS, as if switched on again with the Beo4.

import {localChannel, receive, type Message, type Shared} from "./live";
import STATIONS from "./stations.json";

const OFF_MS = 10000;
const presets = (STATIONS as {preset: number}[]).map(s => s.preset);

interface Mock {
  id: string;
  name: string;
  state: Shared;
  online: boolean;
}

const idle: Shared = {source: "SAT", preset: 5, on: true, playing: false, airplay: false, title: "", muted: false};
const mocks: Mock[] = [
  {id: "mock-ouverture", name: "Ouverture", state: {...idle, playing: true, title: "Mock show"}, online: true},
  {id: "mock-iphone", name: "iPhone", state: {...idle, preset: 12, volume: 14}, online: true},
];

const say = (mock: Mock) =>
  setTimeout(() => receive({type: "device", from: mock.id, name: mock.name, state: {...mock.state}}), 150);

function run(mock: Mock, cmd: string) {
  const s = mock.state;
  const play = /^play (\d+)$/.exec(cmd);
  const step = (by: number) =>
    presets[(presets.indexOf(s.preset ?? presets[0]) + by + presets.length) % presets.length];
  if (play) Object.assign(s, {preset: Number(play[1]), on: true, playing: true, title: "Mock show"});
  else if (cmd === "next" || cmd === "prev") Object.assign(s, {preset: step(cmd === "next" ? 1 : -1), playing: true});
  else if (cmd === "go") Object.assign(s, {on: true, playing: true});
  else if (cmd === "pause") Object.assign(s, {playing: false, title: ""});
  else if (cmd === "mute") s.muted = !s.muted;
  else if ((cmd === "volup" || cmd === "voldown") && s.volume != null)
    s.volume = Math.min(20, Math.max(0, s.volume + (cmd === "volup" ? 1 : -1)));
  else if (cmd === "standby") Object.assign(s, {on: false, playing: false, title: "", muted: false});
  else return;
  if (mock.id === "mock-ouverture" && !s.on) {
    // as the Pi: off the radio's source, gone; back on it later
    mock.online = false;
    setTimeout(() => receive({type: "bye", from: mock.id}), 150);
    setTimeout(() => {
      Object.assign(s, {on: true});
      mock.online = true;
      say(mock);
    }, OFF_MS);
    return;
  }
  say(mock);
}

localChannel((m: Message) => {
  for (const mock of mocks.filter(x => x.online)) {
    if (m.type === "hello") say(mock);
    else if (m.type === "cmd" && m.to === mock.id) run(mock, m.cmd);
  }
});
for (const mock of mocks) say(mock);
// as the real ones: said again every minute, or the page drops them
setInterval(() => mocks.filter(x => x.online).forEach(say), 60000);
console.info("mock devices: Ouverture and iPhone (?devices)");

// Mock listeners for `pnpm run dev` (?listeners; browser.ts imports this only
// in dev): a dozen others on the map, there being no account in dev, moving
// to another station now and then as the channel would tell (receiveHere).
// Twelve, so MAX_SHOWN cuts two; two of them ana, as handles may be the same.

import {listeners, receiveHere} from "./listeners";
import STATIONS from "./stations.json";

const MOVE_MS = 8000;
const names = (STATIONS as {name: string}[]).map(s => s.name);
const handles = ["ana", "kofi", "mei", "lukas", "zara", "ravi", "ines", "theo", "noor", "ana", "yuki", "oskar"];

const pick = () => names[Math.floor(Math.random() * names.length)];
listeners.here = handles.map((handle, i) => ({
  id: `m${i}`,
  who: `w${i}`,
  handle,
  station: pick(),
  at: Date.now() - i * 1000,
}));

setInterval(() => {
  const i = Math.floor(Math.random() * handles.length);
  receiveHere({id: `m${i}`, who: `w${i}`, handle: handles[i], station: pick(), at: Date.now()});
}, MOVE_MS);

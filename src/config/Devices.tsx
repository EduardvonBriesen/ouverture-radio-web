// In the config (the browser build, signed in): the user's devices on the live
// channel (api/live.ts) as a sentence, as the other lines: this browser and
// the others heard, each with the station it plays; the one this page
// controls lit. Pressed, the playback moves there and the page controls it.

import {Fragment} from "preact";
import {Key} from "../ui/Key";
import {SELF, choose, live, type Device} from "../api/live";
import {page} from "../radio/radio";

/** A device's key: its name, and what it plays. */
function label(device: Device) {
  const {playing, preset} = device.state;
  const station = playing && page.state?.stations.find(s => s.preset === preset)?.name;
  return station ? `${device.name}: ${station}` : device.name;
}

export function Devices() {
  if (!live.on) return null;
  const keys = [{id: SELF, text: "this browser"}, ...live.devices.map(d => ({id: d.id, text: label(d)}))];
  return (
    <p class="config-line">
      Plays on{" "}
      {keys.map(({id, text}, i) => (
        <Fragment key={id}>
          {i > 0 && (i === keys.length - 1 ? " or " : ", ")}
          <Key text={text} aria-pressed={live.target === id} onClick={() => choose(id)} />
        </Fragment>
      ))}
      .
    </p>
  );
}

// In the head, in the name's place (the browser build, signed in): the user's
// devices on the live channel (api/live.ts), each a key with its device's
// name, set as the name was: MAC/IPHONE/OUVERTURE. First, lit, the one playing
// (the one this page controls); after it the others in the head's dim, lit
// when pointed at as every key. Pressed, the
// playback moves there and the page controls it. Pointed at, the display's
// corner says its name, or THIS BROWSER for the device the page is on.
// Signed out: the radio's name, as on the Pi.

import {Fragment} from "preact";
import {Key} from "../ui/Key";
import {SELF, choose, deviceName, live} from "../api/live";

export const TITLE = "OUVERTURE/N.RADIO";

export function Devices() {
  if (!live.on) return <>{TITLE}</>;
  const all = [{id: SELF, name: deviceName()}, ...live.devices];
  const playing = all.find(d => d.id === live.target) ?? all[0];
  const keys = [playing, ...all.filter(d => d !== playing)];
  return (
    <>
      {keys.map(({id, name}, i) => (
        <Fragment key={id}>
          {i > 0 && "/"}
          <Key
            class="head-device"
            text={name.toUpperCase()}
            spelledOut={id === SELF ? "This browser" : name}
            aria-label={id === SELF ? `${name}, this browser` : name}
            aria-pressed={id === playing.id}
            onClick={() => choose(id)}
          />
        </Fragment>
      ))}
    </>
  );
}

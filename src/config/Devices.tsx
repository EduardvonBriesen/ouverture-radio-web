// In the head, in the name's place (the browser build, signed in): the user's
// devices on the live channel (api/live.ts), each a key with its device's
// name, set as the name was, the radio's after them: MAC/IPHONE/OUVERTURE/N.RADIO.
// First, lit, the one playing
// (the one this page controls); after it the others in the head's dim, lit
// when pointed at as every key. Pressed, the
// playback moves there and the page controls it. Pointed at, the display's
// corner says its name, or THIS BROWSER for the device the page is on.
// Signed out: the radio's name, as on the Pi.

import {Fragment} from "preact";
import {Key} from "../ui/Key";
import {SELF, choose, deviceName, live} from "../api/live";

export const TITLE = "OUVERTURE/N.RADIO";

/** The devices as the head shows them: the one the page controls first. */
function inOrder() {
  const all = [{id: SELF, name: deviceName()}, ...live.devices];
  const controlled = all.find(d => d.id === live.target) ?? all[0];
  return [controlled, ...all.filter(d => d !== controlled)];
}

/** The name of the device the page controls, as the display shows it (MAC); signed out: OUVERTURE. */
export const controlledName = () => (live.on ? inOrder()[0].name.toUpperCase() : "OUVERTURE");

export function Devices() {
  if (!live.on) return <>{TITLE}</>;
  const keys = inOrder();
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
            aria-pressed={i === 0}
            onClick={() => choose(id)}
          />
        </Fragment>
      ))}
      /N.RADIO
    </>
  );
}

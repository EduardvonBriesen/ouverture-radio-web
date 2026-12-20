// In the head, in the name's place (the browser build, signed in): the user's
// devices on the live channel (api/live.ts), each a key with its device's
// name, set as the name was, the radio's after them: MAC/IPHONE/OUVERTURE/N.RADIO.
// First this one (the device the page is on), the others after it by name:
// an order that stays. Lit, the one the page controls; the others in the
// keys' colour (they can be pressed), lit when pointed at as every key. Pressed, the
// playback moves there and the page controls it. Pointed at, the display's
// corner says its name, or THIS BROWSER for the device the page is on.
// Signed out (a guest too), or this the only device online: the radio's name, as on the Pi.

import {Fragment} from "preact";
import {Key} from "../ui/Key";
import {SELF, choose, deviceName, live} from "../api/live";

export const TITLE = "OUVERTURE/N.RADIO";

/** The devices as the head shows them: this one first, the others by name (live.ts keeps them so). */
const inOrder = () => [{id: SELF, name: deviceName()}, ...live.devices];

/** The device the page controls (this one, if that one is gone). */
const controlled = () => {
  const all = inOrder();
  return all.find(d => d.id === live.target) ?? all[0];
};

/** Others to switch to: signed in, and another device online. */
const switching = () => live.account && live.devices.length > 0;

/** The name of the device the page controls, as the display shows it (MAC); none to switch to: OUVERTURE. */
export const controlledName = () => (switching() ? controlled().name.toUpperCase() : "OUVERTURE");

export function Devices() {
  if (!switching()) return <>{TITLE}</>;
  const keys = inOrder(),
    lit = controlled();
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
            aria-pressed={id === lit.id}
            onClick={() => choose(id)}
          />
        </Fragment>
      ))}
      /N.RADIO
    </>
  );
}

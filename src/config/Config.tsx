// The config, in the globe's place: the streaming service the songs noted open
// in (lit: the one chosen; none yet, both shown under the notes), the keys'
// sounds on or off (ui/sound.ts), and in the
// browser build the account (Account.tsx): the notes, favorites and settings
// on every device signed in, and the device that plays (Devices.tsx).

import "./Config.css";
import {Fragment, type HTMLAttributes} from "preact";
import {Key} from "../ui/Key";
import {setSounds, sounds} from "../ui/sound";
import {Account} from "./Account";
import {Devices} from "./Devices";
import {SERVICES} from "../types";
import {STREAMING, notes, setService} from "../notes/notes";

// signing in: the browser build's (on the Pi, the notes and favorites are the Pi's)
const ACCOUNTS = import.meta.env.MODE !== "pi";

export function Config(props: HTMLAttributes<HTMLElement>) {
  return (
    <section id="config" class="panel config" {...props}>
      <p class="panel-head">CONFIG</p>
      <div class="panel-body config-body">
        {/* a sentence each, its keys in it (as Account.tsx's "log in") */}
        <p class="config-line">
          Songs open in{" "}
          {SERVICES.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && " or "}
              <Key text={STREAMING[id].name} aria-pressed={notes.service === id} onClick={() => setService(id)} />
            </Fragment>
          ))}
          .
        </p>
        <p class="config-line">
          Key sounds <Key text="on" aria-pressed={sounds.value} onClick={() => setSounds(true)} /> or{" "}
          <Key text="off" aria-pressed={!sounds.value} onClick={() => setSounds(false)} />.
        </p>
        {ACCOUNTS && <Devices />}
        {ACCOUNTS && <Account />}
      </div>
    </section>
  );
}

// The config, the whole column now (App.tsx), closed by its own key or the
// head's: the streaming service the songs noted open in (lit: the one
// chosen; none yet, both shown under the notes), the keys' sounds on or off
// (ui/sound.ts), and in the browser build the handle the others see on their
// maps (Account.tsx Live) and the account (Account.tsx): the notes,
// favorites and settings on every device signed in.

import "./Config.css";
import {Fragment, type HTMLAttributes} from "preact";
import {Key} from "../ui/Key";
import {setSounds, sounds} from "../ui/sound";
import {Account, Live} from "./Account";
import {isAdmin} from "./admin";
import {Stations} from "./Stations";
import {SERVICES} from "../types";
import {STREAMING, notes, setService} from "../notes/notes";

// signing in: the browser build's (on the Pi, the notes and favorites are the Pi's)
const ACCOUNTS = import.meta.env.MODE !== "pi";

export function Config({onClose, ...props}: HTMLAttributes<HTMLElement> & {onClose: () => void}) {
  return (
    <section id="config" class="panel config" {...props}>
      <p class="panel-head">
        CONFIG
        <Key text="CLOSE" aria-label="Close CONFIG" onClick={onClose} />
      </p>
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
        {ACCOUNTS && <Live />}
        {ACCOUNTS && <Account />}
        {ACCOUNTS && isAdmin.value && <Stations />}
      </div>
    </section>
  );
}

// The setup, in the globe's place: the streaming service the songs noted open
// in (lit: the one chosen; none yet, both shown under the notes), and in the
// browser build the account (Account.tsx): the notes, favorites and settings
// on every device signed in.

import "./Setup.css";
import {Fragment, type HTMLAttributes} from "preact";
import {Key} from "../ui/Key";
import {Account} from "./Account";
import {SERVICES} from "../types";
import {STREAMING, notes, setService} from "../notes/notes";

// signing in: the browser build's (on the Pi, the notes and favorites are the Pi's)
const ACCOUNTS = import.meta.env.MODE !== "pi";

export function Setup(props: HTMLAttributes<HTMLElement>) {
  return (
    <section id="setup" class="panel setup" {...props}>
      <p class="panel-head">SETUP</p>
      <div class="panel-body setup-body">
        <p class="setup-line">
          <span>songs open in </span>
          {SERVICES.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && <span>or</span>}
              <Key text={STREAMING[id].name} aria-pressed={notes.service === id} onClick={() => setService(id)} />
            </Fragment>
          ))}
        </p>
        {ACCOUNTS && <Account />}
      </div>
    </section>
  );
}

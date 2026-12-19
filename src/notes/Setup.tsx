// The setup, in the globe's place: the streaming service the songs noted open
// in (lit: the one chosen; none yet, both shown under the notes), and in the
// browser build the account (Account.tsx), for the notes on every device.

import type {HTMLAttributes} from "preact";
import {Key} from "../ui/Key";
import {Account} from "./Account";
import {ACCOUNTS, SERVICES, notes, setService} from "./notes";

export function Setup(props: HTMLAttributes<HTMLElement>) {
  return (
    <section id="setup" class="setup" {...props}>
      <p class="setup-head">SETUP</p>
      <div class="setup-body">
        <p class="setup-line">
          <span>SONGS OPEN IN</span>
          {SERVICES.map(s => (
            <Key key={s.id} text={s.name} aria-pressed={notes.service === s.id} onClick={() => setService(s.id)} />
          ))}
        </p>
        {ACCOUNTS && <Account />}
      </div>
    </section>
  );
}

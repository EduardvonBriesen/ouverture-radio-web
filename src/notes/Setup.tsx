// The setup, in the globe's place: the streaming service the songs noted open
// in (lit: the one chosen; none yet, both shown under the notes), and in the
// browser build the account (Account.tsx), for the notes on every device.

import {Fragment, type HTMLAttributes} from "preact";
import {Key} from "../ui/Key";
import {Account} from "./Account";
import {SERVICES} from "../types";
import {ACCOUNTS, STREAMING, notes, setService} from "./notes";

export function Setup(props: HTMLAttributes<HTMLElement>) {
  return (
    <section id="setup" class="setup" {...props}>
      <p class="setup-head">SETUP</p>
      <div class="setup-body">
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

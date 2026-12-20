// How long each station has played (by name, ms): the account's totals as
// last sent back (api/account.ts), and the time heard here not sent yet; the
// account adds what each device sends, so no device's time is lost to
// another's. Not signed in (and the Pi's build, no account): all of it unsent.

import {signal} from "@preact/signals";
import {load} from "./stored";

const UNSENT_KEY = "radio-web-played"; // the play time from before the account kept it: unsent
const BOOK_KEY = "radio-web-played-account";

export const playedBook = signal(load<Record<string, number>>(BOOK_KEY, {}));
export const playedUnsent = signal(load<Record<string, number>>(UNSENT_KEY, {}));

/** A station's play time, every device's that was sent and this one's not yet. */
export const playedMs = (name: string) => (playedBook.value[name] ?? 0) + (playedUnsent.value[name] ?? 0);

/** Time heard here, to send. */
export function addPlayed(name: string, ms: number) {
  playedUnsent.value = {...playedUnsent.value, [name]: (playedUnsent.value[name] ?? 0) + ms};
  localStorage.setItem(UNSENT_KEY, JSON.stringify(playedUnsent.value));
}

const TICK_MS = 1000;
// a longer gap between ticks (asleep): not counted; past a background tab's
// slowest timers (once a minute), so a tab playing behind others still counts
const GAP_MS = 90_000;

/** Counted while `heard` names a station, each tick the time since the last. */
export function countPlayed(heard: () => string | undefined) {
  let last = Date.now();
  return setInterval(() => {
    const now = Date.now(),
      name = heard();
    if (name && now - last < GAP_MS) addPlayed(name, now - last);
    last = now;
  }, TICK_MS);
}

/** Sent (`sent`) and the account's totals back (`book`): what was heard meanwhile stays unsent. */
export function playedSent(sent: Record<string, number>, book: Record<string, number>) {
  const unsent = {...playedUnsent.value};
  for (const [name, ms] of Object.entries(sent)) {
    unsent[name] = (unsent[name] ?? 0) - ms;
    if (unsent[name] <= 0) delete unsent[name];
  }
  playedUnsent.value = unsent;
  playedBook.value = book;
  localStorage.setItem(UNSENT_KEY, JSON.stringify(unsent));
  localStorage.setItem(BOOK_KEY, JSON.stringify(book));
}

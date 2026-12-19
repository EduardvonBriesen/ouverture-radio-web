// The keyboard: a preset number, as on the Beo4, and the list stepped
// through. The page's state is radio.ts's; this reads the keys and the
// stations' rows (focus).

import {ENTRY_DIGITS, ENTRY_MS, choose, page, showMessage, stationOf} from "./radio";

// Digits (two at most) show on the display; Enter plays that station,
// Backspace takes the last digit back, Escape forgets them.
// Up and down step through the list (the stations shown): the station
// focused is lit, on the globe and in the info as if hovered; Enter plays it
// (the key's own click), Escape leaves the list.

/** Focus the station before (-1) or after (+1) the one focused; from outside
 * the list, the one playing or else the first. */
function stepList(step: number) {
  const buttons = [...document.querySelectorAll<HTMLElement>(".stations li:not([hidden]) .station")];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  let next;
  if (at >= 0) next = buttons[Math.min(buttons.length - 1, Math.max(0, at + step))];
  else next = buttons.find(b => b.classList.contains("selected")) ?? buttons[0];
  next.focus({preventScroll: true});
  next.scrollIntoView({block: "nearest"});
}

export function onKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || !page.state) return;
  if ((event.target as Element).closest?.("input, textarea")) return; // a note being typed
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    page.entry = null;
    stepList(event.key === "ArrowUp" ? -1 : 1);
    event.preventDefault();
    return;
  }
  const focused = document.activeElement as HTMLElement | null;
  if (event.key === "Escape" && !page.entry && focused?.classList.contains("station")) {
    focused.blur();
    return;
  }
  const digits = page.entry?.digits ?? "";
  if (/^[0-9]$/.test(event.key)) {
    if (digits.length < ENTRY_DIGITS) page.entry = {digits: digits + event.key, until: Date.now() + ENTRY_MS};
  } else if (!page.entry) {
    return; // Enter and the rest as ever (a focused key)
  } else if (event.key === "Enter") {
    const p = Number(digits);
    page.entry = null;
    if (stationOf(p)) choose(p);
    else showMessage(`no station ${digits}`);
  } else if (event.key === "Backspace") {
    page.entry = digits.length > 1 ? {digits: digits.slice(0, -1), until: Date.now() + ENTRY_MS} : null;
  } else if (event.key === "Escape") {
    page.entry = null;
  } else {
    return;
  }
  event.preventDefault();
}

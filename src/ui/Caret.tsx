// The text fields' caret as the display's: a block of 5x7 dots in the
// character cell, blinking over the character as an LCD's cursor does.
// The browser's own caret is transparent (.field, styles/global.css); this block is drawn
// over the field focused, where its caret is: the font is monospaced (a
// character 6 dots wide, 7 high over the baseline, a line 12 dots with the
// leading), so the caret's place is its index in the text.

import "./Caret.css";
import {useEffect, useRef} from "preact/hooks";
import {useEvent} from "./events";

type Field = HTMLInputElement | HTMLTextAreaElement;

const isField = (el: EventTarget | null): el is Field =>
  el instanceof Element && el.matches("input[type=text], input[type=search], input[type=password], textarea");

export function Caret() {
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<Field | null>(null); // the text field focused
  const frame = useRef(0);

  /** Place the block at the caret, or hide it (no field, a selection). */
  function place() {
    frame.current = 0;
    const caret = ref.current,
      f = field.current;
    if (!caret) return;
    if (!f || f.selectionStart !== f.selectionEnd) {
      caret.hidden = true;
      return;
    }
    const box = f.getBoundingClientRect();
    const style = getComputedStyle(f);
    const dot = parseFloat(style.fontSize) / 8; // the font's dot: 1/8 em
    const left = box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const at = f.selectionStart ?? 0;
    let x: number, lineTop: number;
    if (f instanceof HTMLTextAreaElement) {
      // wrapped at any character (NoteItem.css): so many to a line of 12 dots
      const cols = Math.max(1, Math.floor(f.clientWidth / (6 * dot)));
      x = left + (at % cols) * 6 * dot;
      lineTop = box.top + Math.floor(at / cols) * 12 * dot - f.scrollTop;
    } else {
      x = left + at * 6 * dot - f.scrollLeft;
      lineTop = box.top + (box.height - 12 * dot) / 2; // a line of 12 dots, centred
    }
    const y = lineTop + 2 * dot; // the leading above the 7 rows
    // outside the field (scrolled away in the notes' list): not shown
    const clip = f.closest(".panel-head, .panel-body")?.getBoundingClientRect() ?? box;
    caret.hidden = x < box.left - dot || x > box.right || y < clip.top || y + 7 * dot > clip.bottom;
    Object.assign(caret.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${5 * dot}px`,
      height: `${7 * dot}px`,
    });
  }

  function update() {
    if (!frame.current) frame.current = requestAnimationFrame(place);
  }

  /** Moved or typed: solid at once, blinking again from there. */
  function restartBlink() {
    const caret = ref.current;
    if (!caret) return;
    caret.classList.remove("caret-blink");
    caret.getBoundingClientRect(); // a layout: the animation from its start
    caret.classList.add("caret-blink");
    update();
  }

  const onField = (event: Event) => {
    if (event.target === field.current) restartBlink();
  };

  useEvent(document, "focusin", event => {
    field.current = isField(event.target) ? event.target : null;
    restartBlink();
  });
  useEvent(document, "focusout", () => {
    field.current = null;
    update();
  });
  useEvent(document, "input", onField);
  useEvent(document, "keydown", onField);
  useEvent(document, "keyup", onField);
  useEvent(document, "pointerup", onField);
  useEvent(document, "select", onField);
  useEvent(document, "selectionchange", update);
  useEvent(document, "scroll", update, true);
  useEvent(window, "resize", update);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return <div class="caret" aria-hidden="true" hidden ref={ref} />;
}

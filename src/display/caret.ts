// The text fields' caret as the display's: a block of 5x7 dots in the
// character cell, blinking over the character as an LCD's cursor does.
// The browser's own caret is transparent (style.css); this block is drawn
// over the field focused, where its caret is: the font is monospaced (a
// character 6 dots wide, 7 high over the baseline, a line 12 dots with the
// leading), so the caret's place is its index in the text.

const BLINK_RESTART = "caret-blink";

export function installCaret() {
  const caret = document.createElement("div");
  caret.className = "caret";
  caret.setAttribute("aria-hidden", "true");
  document.body.append(caret);

  let field: HTMLInputElement | HTMLTextAreaElement | null = null;   // the text field focused
  let frame = 0;

  /** Place the block at the caret, or hide it (no field, a selection). */
  function place() {
    frame = 0;
    if (!field || field.selectionStart !== field.selectionEnd) {
      caret.hidden = true;
      return;
    }
    const box = field.getBoundingClientRect();
    const style = getComputedStyle(field);
    const dot = parseFloat(style.fontSize) / 8;        // the font's dot: 1/8 em
    const left = box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const at = field.selectionStart ?? 0;
    let x: number, lineTop: number;
    if (field instanceof HTMLTextAreaElement) {
      // wrapped at any character (style.css): so many to a line of 12 dots
      const cols = Math.max(1, Math.floor(field.clientWidth / (6 * dot)));
      x = left + (at % cols) * 6 * dot;
      lineTop = box.top + Math.floor(at / cols) * 12 * dot - field.scrollTop;
    } else {
      x = left + at * 6 * dot - field.scrollLeft;
      lineTop = box.top + (box.height - 12 * dot) / 2;   // a line of 12 dots, centred
    }
    const y = lineTop + 2 * dot;                        // the leading above the 7 rows
    // outside the field (scrolled away in the notes' list): not shown
    const clip = field.closest(".notes-list, .notes-head")?.getBoundingClientRect() ?? box;
    caret.hidden = x < box.left - dot || x > box.right || y < clip.top || y + 7 * dot > clip.bottom;
    Object.assign(caret.style, {
      left: `${x}px`, top: `${y}px`, width: `${5 * dot}px`, height: `${7 * dot}px`,
    });
  }

  function update() {
    if (!frame) frame = requestAnimationFrame(place);
  }

  /** Moved or typed: solid at once, blinking again from there. */
  function restartBlink() {
    caret.classList.remove(BLINK_RESTART);
    void caret.offsetWidth;          // the animation from its start
    caret.classList.add(BLINK_RESTART);
    update();
  }

  const isField = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
    el instanceof Element && el.matches("input[type=text], input[type=search], textarea");

  document.addEventListener("focusin", event => {
    field = isField(event.target) ? event.target : null;
    restartBlink();
  });
  document.addEventListener("focusout", () => {
    field = null;
    update();
  });
  for (const type of ["input", "keydown", "keyup", "pointerup", "select"])
    document.addEventListener(type, event => {
      if (event.target === field) restartBlink();
    });
  document.addEventListener("selectionchange", update);
  document.addEventListener("scroll", update, true);    // the notes' list scrolled
  window.addEventListener("resize", update);
}

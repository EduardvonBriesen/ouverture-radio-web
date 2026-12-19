// The mouse as the globe's 2x2 red dot, locked to the grid of dots the
// display and the globe share (grid: the display's): a block drawn over the
// page, moved a whole dot at a time, the pointer nearest its middle; the
// system's own is none (styles/global.css). A mouse only (a finger shows none), and
// not over a text field (the system's I-beam) or a city the globe points at
// (its own red dot blinks there).

import "./GridCursor.css";
import {useRef} from "preact/hooks";
import type {Grid} from "../display/DotMatrixDisplay";
import {useEvent} from "./events";
import {redDot} from "./layout";

const OWN = "input:not([readonly]), textarea, .pointing"; // the I-beam there, or none

export function GridCursor({grid}: {grid: () => Grid | null}) {
  const ref = useRef<HTMLDivElement>(null);
  const hide = () => {
    ref.current!.hidden = true;
  };

  useEvent<PointerEvent>(document, "pointermove", event => {
    const el = ref.current!,
      g = grid();
    if (event.pointerType !== "mouse" || !g || (event.target as Element).closest?.(OWN)) return hide();
    const dot = redDot(g.pitch);
    // the first of its two dots each way: the pointer nearest the middle
    const first = (v: number, origin: number) => origin + Math.floor((v - origin) / dot.pitch - 0.5) * dot.pitch;
    Object.assign(el.style, {
      left: `${first(event.clientX, g.x)}px`,
      top: `${first(event.clientY, g.y)}px`,
      width: `${dot.size}px`,
      height: `${dot.size}px`,
      backgroundImage: dot.url,
    });
    el.hidden = false;
  });
  // out of the window
  useEvent<PointerEvent>(document, "pointerout", event => {
    if (!event.relatedTarget) hide();
  });

  return <div class="grid-cursor-dot" aria-hidden="true" hidden ref={ref} />;
}

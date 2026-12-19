// The start screen, over the page: one button, POWER, lit only hovered or
// focused, as any button; a click anywhere on the page starts, as POWER
// does. The browser build plays the stations in the page, and a browser
// lets a page sound only after a click or key on it; shown only when the
// browser says it would not (App.tsx). The page behind it is inert till then.

import "./StartScreen.css";
import {useEvent} from "./events";

export function StartScreen({onStart}: {onStart: () => void}) {
  useEvent(document, "click", onStart); // POWER's click too (Enter or Space on it): once
  return (
    <div class="start">
      <button type="button" class="power" aria-label="Power: the radio with its sound">
        POWER
      </button>
    </div>
  );
}

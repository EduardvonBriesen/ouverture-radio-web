// A station's star: pressed for a favorite; a press makes it one, or no
// longer (kept on the Pi; in the browser build in the browser, and signed in for the user). Named for its station, the state in aria-pressed.

import "./FavStar.css";
import {toggleFavorite} from "../radio/radio";
import type {Station} from "../types";
import {Key} from "../ui/Key";

export function FavStar({station}: {station: Station | undefined}) {
  return (
    <Key
      class="fav"
      text="*"
      hidden={!station}
      aria-label={`Favorite: ${station?.name ?? ""}`}
      aria-pressed={Boolean(station?.favorite)}
      spelledOut={station?.favorite ? "Unfavorite" : "Favorite"}
      onClick={() => {
        if (station) toggleFavorite(station.preset);
      }}
    />
  );
}

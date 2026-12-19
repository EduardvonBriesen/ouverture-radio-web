// A station's star: pressed for a favorite; a press makes it one, or no
// longer (kept on the Pi). Named for its station, the state in aria-pressed.

import {toggleFavorite} from "../radio/radio";
import type {Station} from "../types";
import {Key} from "../ui/Key";

export function FavStar({station, id}: {station: Station | undefined; id?: string}) {
  return (
    <Key
      class="fav"
      id={id}
      text="*"
      hidden={!station}
      aria-label={`Favorite: ${station?.name ?? ""}`}
      aria-pressed={Boolean(station?.favorite)}
      word={station?.favorite ? "Unfavorite" : "Favorite"}
      onClick={() => {
        if (station) toggleFavorite(station.preset);
      }}
    />
  );
}

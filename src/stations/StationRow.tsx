// A station's row: its key (number, name, city), lit as it is shown
// elsewhere (playing, typed, hovered (a note's station too), pointed at or
// explored on the globe, locked there), and its star; hidden when the filters leave it out. Not a Key:
// hovered, the display shows the station.

import {pad} from "../lib/text";
import {onStation, page, passes, selectedPreset, typedPreset} from "../radio/radio";
import type {Station} from "../types";
import {usePress} from "../ui/press";
import {FavStar} from "./FavStar";

export function StationRow({station}: {station: Station}) {
  const [pressed, press] = usePress();
  const p = station.preset;
  const explored = page.explore?.preset === p;
  const lit = {
    selected: selectedPreset() === p,
    typed: typedPreset() === p,
    hovered: page.hoveredPreset === p,
    pointed: page.pointedPreset === p,
    explored,
    locked: explored && Boolean(page.explore?.locked),
    pressed,
  };
  const classes = ["station", ...Object.keys(lit).filter(name => lit[name as keyof typeof lit])];
  return (
    <li hidden={!passes(station)}>
      <button
        type="button"
        class={classes.join(" ")}
        data-preset={station.preset}
        onClick={() => {
          press();
          onStation(station.preset);
        }}
      >
        <span class="name">
          <span class="num">{`${pad(station.preset)} `}</span>
          {station.name}
        </span>
        <span class="city">{station.city}</span>
      </button>
      <FavStar station={station} />
    </li>
  );
}

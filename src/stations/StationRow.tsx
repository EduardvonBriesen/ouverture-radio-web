// A station's row: its key (number, name, city), lit as it is shown
// elsewhere (playing, typed, pointed at or explored on the globe, locked
// there), and its star. Not a Key: hovered, the display shows the station.

import {pad} from "../lib/text";
import {onStation} from "../radio/radio";
import type {Station} from "../types";
import {usePress} from "../ui/press";
import {FavStar} from "./FavStar";

type Lit = {selected: boolean; typed: boolean; pointed: boolean; explored: boolean; locked: boolean};

export function StationRow({station, hidden, ...lit}: {station: Station; hidden: boolean} & Lit) {
  const [pressed, press] = usePress();
  const classes = [
    "station",
    ...Object.entries({...lit, pressed})
      .filter(([, on]) => on)
      .map(([name]) => name),
  ];
  return (
    <li hidden={hidden}>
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
          <span class="num">{`${pad(station.preset)}  `}</span>
          {station.name}
        </span>
        <span class="city">{station.city}</span>
      </button>
      <FavStar station={station} />
    </li>
  );
}

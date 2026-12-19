<!-- A station's row: its key (number, name, city), lit as it is shown
     elsewhere (playing, typed, pointed at or explored on the globe, locked
     there), and its star. Not a Key: hovered, the display shows the station.
     class: directives, not a class list: they leave .pressed (pressable) be. -->
<script lang="ts">
  import {pad} from "../lib/text";
  import {onStation} from "../radio/radio.svelte";
  import type {Station} from "../types";
  import {pressable} from "../ui/press";
  import FavStar from "./FavStar.svelte";

  let {station, hidden, selected, typed, pointed, explored, locked}: {
    station: Station;
    hidden: boolean;
    selected: boolean;
    typed: boolean;
    pointed: boolean;
    explored: boolean;
    locked: boolean;
  } = $props();
</script>

<li {hidden}>
  <button type="button" class="station" class:selected class:typed class:pointed class:explored class:locked data-preset={station.preset}
          onclick={() => onStation(station.preset)} {@attach pressable}><span class="name"><span class="num">{`${pad(station.preset)}  `}</span>{station.name}</span><span class="city">{station.city}</span></button>
  <FavStar {station} />
</li>

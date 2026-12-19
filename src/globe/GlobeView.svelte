<!-- The dot-matrix globe (globe.ts) on its canvas, on the display's grid of
     dots (grid), with the station cities; told the station playing,
     hovered, chosen. Hidden, and the page works on, without WebGL.
     artwork(preset) is a station's lock screen picture. -->
<script lang="ts">
  import {onMount} from "svelte";
  import type {HTMLCanvasAttributes} from "svelte/elements";
  import {onPixels} from "../ui/layout";
  import type {Station} from "../types";
  import {Globe, type Explored} from "./globe";

  let {stations, active, playing, chosen, hovered, grid, onexplore, onpoint, onchoose, onrelease, ...rest}:
      Omit<HTMLCanvasAttributes, "hidden"> & {
    stations: Station[];
    /** the station playing or tuning, or null */
    active: number | null;
    /** sound playing: the red dot blinks */
    playing: boolean;
    /** a station chosen (not a preview): a city must be nearer to be explored */
    chosen: boolean;
    /** the station hovered or typed in the list, or null: turned to */
    hovered: number | null;
    /** the display's dots, for the globe's on the same grid */
    grid: () => {pitch: number; x: number; y: number} | null;
    onexplore: (e: Explored | null, held: boolean) => void;
    onpoint: (preset: number | null) => void;
    onchoose: (preset: number) => void;
    onrelease: (preset: number, locked: boolean) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let globe = $state.raw<Globe | null>(null);
  let failed = $state(false);

  onMount(() => {
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim();
    let g: Globe;
    try {
      g = new Globe(canvas, {
        colors: {on: color("--lcd"), off: color("--lcd-off"), selected: color("--sel")},
        pitch: () => grid()?.pitch ?? 4,
        origin: () => grid() ?? {x: 0, y: 0},
      });
    } catch (error) {               // the page works without it
      console.error("globe:", error);
      failed = true;
      return;
    }
    // the props' callbacks as they are when called
    g.onExplore = (e, held) => onexplore(e, held);
    g.onPoint = preset => onpoint(preset);
    g.onChoose = preset => onchoose(preset);
    g.onRelease = (preset, locked) => onrelease(preset, locked);
    globe = g;
    return () => g.destroy();
  });

  $effect(() => {
    if (!globe) return;
    globe.setStations(stations);
    globe.setActive(active);
    globe.setPlaying(playing);
    globe.setChosen(chosen);
    globe.hover(hovered);
  });

  /** A station's lock screen picture (PNG data url), "" before the land or without the globe. */
  export function artwork(preset: number) {
    return globe?.artwork(preset) ?? "";
  }
</script>

<canvas id="globe" class="globe" hidden={failed} {...rest} bind:this={canvas} {@attach onPixels}></canvas>

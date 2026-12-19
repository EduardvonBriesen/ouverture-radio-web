<!-- The dot-matrix display (matrix.ts): two lines and a word in the top
     right corner, on a canvas kept on whole screen pixels; its text again
     for screen readers. grid() gives where its dots are, for the globe's. -->
<script lang="ts">
  import {onMount} from "svelte";
  import {onPixels} from "../ui/layout";
  import {DotMatrix} from "./matrix";

  let {line1, line2, corner = ""}: {line1: string; line2: string; corner?: string} = $props();

  let canvas: HTMLCanvasElement;
  let matrix = $state.raw<DotMatrix | null>(null);

  onMount(() => {
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const m = new DotMatrix(canvas, {on: color("--lcd"), off: color("--lcd-off")});
    matrix = m;
    return () => m.destroy();
  });

  $effect(() => {
    matrix?.setLine(0, line1);
    matrix?.setLine(1, line2);
  });
  $effect(() => { matrix?.setCorner(corner); });

  /** Fit the dots to the canvas's width again (the window resized). */
  export function resize() {
    matrix?.resize();
  }

  /** The dots' pitch (CSS px) and where the first starts (client CSS px). */
  export function grid() {
    if (!matrix) return null;
    const box = canvas.getBoundingClientRect();
    return {pitch: matrix.pitch, x: box.left + matrix.left(), y: box.top};
  }
</script>

<canvas id="display" class="display" aria-hidden="true" bind:this={canvas} {@attach onPixels}></canvas>
<p id="display-text" class="visually-hidden" aria-live="polite">{line1 || line2 ? `${line1}. ${line2}` : ""}</p>

<!-- The ticks (sound.ts): once for each element that lights under the mouse
     as it comes onto it (not for its children, not for a finger: a tap sends
     a pointerover too), and lower when one is clicked (or pressed with Enter
     or Space). The page may sound from the first click or key on. -->
<script lang="ts">
  import {blip, click, unlock} from "./sound";

  const HOVERED = "button, a[href], input";
  let current: Element | null = null;

  const lit = (event: Event) => {
    const element = (event.target as Element).closest(HOVERED);
    return element && !(element as HTMLButtonElement).disabled ? element : null;
  };
</script>

<!-- unlocked first (capture), so the first click sounds too -->
<svelte:document
  onpointerdowncapture={unlock} onkeydowncapture={unlock}
  onpointerover={event => {
    if (event.pointerType !== "mouse") return;
    const element = lit(event);
    if (element && element !== current) blip();
    current = (event.target as Element).closest(HOVERED);
  }}
  onclick={event => { if (lit(event)) click(); }} />

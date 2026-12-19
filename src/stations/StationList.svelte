<!-- The station list, the filters let through: a station hovered or focused
     is shown as such (on the globe, in the info), and, with a mouse, played
     while none is chosen; the mouse near the list's top or bottom scrolls it.
     A line when none is shown, and messages over its end. -->
<script lang="ts">
  import {emptyText, page, passes, preset, preview, radio, typedPreset} from "../radio/radio.svelte";
  import StationRow from "./StationRow.svelte";

  const EDGE_PX = 40;               // the mouse this near the list's top or bottom scrolls it
  const EDGE_SPEED = 500;           // px a second at the very edge

  let list: HTMLOListElement;
  const stations = $derived(page.state?.stations ?? []);
  const typed = $derived(typedPreset());
  const playing = $derived(radio() ? preset() : null);

  // a station typed is shown as one hovered: brought into view
  $effect(() => {
    if (typed != null) list.querySelector(`.station[data-preset="${typed}"]`)?.scrollIntoView({block: "nearest"});
  });
  // the filters changed: from the top
  $effect(() => {
    void [page.continent, page.favoritesOnly];
    list.scrollTop = 0;
  });

  const presetAt = (event: Event) => Number((event.target as Element).closest<HTMLElement>(".station")?.dataset.preset) || null;
  function hover(event: Event) {
    const p = presetAt(event);
    if (p) page.hoveredPreset = p;
  }

  let edgeSpeed = 0, edgeLast = 0, edgeFrame = 0;
  function edgeScroll(now: number) {
    if (!edgeSpeed) return;
    const dt = Math.min(0.1, (now - edgeLast) / 1000);
    edgeLast = now;
    list.scrollTop += edgeSpeed * dt;
    edgeFrame = requestAnimationFrame(edgeScroll);
  }
  function edge(event: PointerEvent) {   // a mouse only: a finger scrolls the list itself
    if (event.pointerType !== "mouse") return;
    const box = list.getBoundingClientRect();
    const top = event.clientY - box.top, bottom = box.bottom - event.clientY;
    const speed = top < EDGE_PX && list.scrollTop > 0 ? -EDGE_SPEED * (1 - top / EDGE_PX)
                : bottom < EDGE_PX ? EDGE_SPEED * (1 - bottom / EDGE_PX) : 0;
    if (speed && !edgeSpeed) {
      edgeLast = performance.now();
      edgeFrame = requestAnimationFrame(edgeScroll);
    }
    edgeSpeed = speed;
  }
  $effect(() => () => cancelAnimationFrame(edgeFrame));
</script>

<div class="list">
  <ol id="stations" class="stations" aria-label="Stations" bind:this={list}
      onmouseover={hover} onfocusin={hover}
      onmouseleave={() => { page.hoveredPreset = null; }} onfocusout={() => { page.hoveredPreset = null; }}
      onpointerover={e => { const p = presetAt(e); if (e.pointerType === "mouse" && p) preview(p); }}
      onpointermove={edge}
      onpointerleave={e => { edgeSpeed = 0; if (e.pointerType === "mouse") preview(null); }}>
    {#each stations as station (station.preset)}
      {@const explored = page.explore?.preset === station.preset}
      <StationRow {station} hidden={!passes(station)} selected={playing === station.preset} typed={typed === station.preset}
                  pointed={page.pointedPreset === station.preset} {explored} locked={explored && Boolean(page.explore?.locked)} />
    {/each}
  </ol>
  <p id="stations-empty" class="stations-empty" hidden={!page.state || stations.some(passes)}>{emptyText()}</p>
  <output id="message" class="message">{page.message}</output>
</div>

<!-- The Ouverture radio page: the head, the dot-matrix display, the keys, the
     filters and the station list, and below it the globe, the station's info
     or the notes (tabs). The state comes from the API (watchState); the
     components show it and call radio.svelte.ts. -->
<script lang="ts">
  import {onMount} from "svelte";
  import {watchState} from "@api";
  import DotMatrixDisplay from "./display/DotMatrixDisplay.svelte";
  import GlobeView from "./globe/GlobeView.svelte";
  import NoteList from "./notes/NoteList.svelte";
  import MediaSession from "./radio/MediaSession.svelte";
  import RadioKeys from "./radio/RadioKeys.svelte";
  import {RENDER_MS, VIEWS, chooseOnGlobe, describe, expire, explore, noneChosen, onKeydown, onState, page, playing,
          preset, preview, radio, scrollToStation, setView, showMessage, stationOf, typedPreset, viewFromHash} from "./radio/radio.svelte";
  import Filters from "./stations/Filters.svelte";
  import Info from "./stations/Info.svelte";
  import StationList from "./stations/StationList.svelte";
  import Caret from "./ui/Caret.svelte";
  import {hint} from "./ui/hint.svelte";
  import HoverSound from "./ui/HoverSound.svelte";
  import {blip, click} from "./ui/sound";
  import Tabs from "./ui/Tabs.svelte";
  import Viewport from "./ui/Viewport.svelte";

  const TABS = VIEWS.map(id => ({id, text: id.toUpperCase()}));
  const RULE = "-".repeat(120);     // cut to the page's width (style.css)

  let display: DotMatrixDisplay;
  let globe: GlobeView;
  const lines = $derived(describe());
  const sounding = $derived(Boolean(page.state?.playing || page.state?.airplay));

  /** The head's red dot (style.css) blinks on the clock the globe's does
   * (performance.now()): in unison, from when it starts. */
  const inUnison = (head: HTMLElement) => {
    if (!sounding) return;
    for (const blink of head.getAnimations({subtree: true})) blink.startTime = 0;
  };

  $effect(() => {
    if (document.title !== lines.title) document.title = lines.title;
  });
  $effect(() => {                   // the view shown: the root's data-view (style.css; index.html sets it first)
    document.documentElement.dataset.view = page.view;
  });

  onMount(() => {
    const watch = watchState(onState, () => showMessage("no connection"));
    const visible = () => { if (!document.hidden) watch.reconnect(); };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(expire, RENDER_MS);
    return () => {
      watch.close();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  });

  // the mouse on the globe points at a station: shown as hovered (lit in the
  // list, brought into view there, in the info); the globe turns on. Played
  // while none is chosen (a click chooses it), until the mouse leaves it.
  function point(p: number | null) {
    if (p != null && p !== page.pointedPreset) blip();
    page.pointedPreset = p;
    preview(p);
    if (p != null) scrollToStation(p);
  }
  function chooseCity(p: number) {
    click();
    chooseOnGlobe(p);
  }
</script>

<svelte:document onkeydown={onKeydown} />
<svelte:window onhashchange={() => setView(viewFromHash())} />
<Viewport onresize={() => display.resize()} />
<Caret />
<HoverSound />
<MediaSession station={radio() ? stationOf(preset()) : undefined} playing={playing()}
              show={page.state?.playing && !page.pending ? page.state.title : ""} artwork={p => globe?.artwork(p) ?? ""} />

<main class="page">
  <!-- the red dot before it blinks while something plays: the radio or AirPlay -->
  <header class="head" class:playing={sounding} {@attach inUnison}>OUVERTURE/N.RADIO</header>

  <DotMatrixDisplay bind:this={display} line1={lines.line1} line2={lines.line2} corner={hint.word} />
  <RadioKeys />
  <div class="rule" aria-hidden="true">{RULE}</div>
  <Filters />
  <StationList />
  <div class="rule" aria-hidden="true">{RULE}</div>

  <!-- below the list, the rest: the globe with the station cities, the
       station's info, or the notes; the tabs in its corner choose -->
  <div class="globe-box">
    <GlobeView bind:this={globe} role="tabpanel" aria-labelledby="view-globe" tabindex={page.view === "globe" ? 0 : -1}
               stations={page.state?.stations ?? []} active={radio() ? preset() : null} playing={Boolean(page.state?.playing)}
               chosen={!noneChosen()} hovered={typedPreset() ?? page.hoveredPreset} grid={() => display?.grid() ?? null}
               onexplore={explore} onpoint={point} onchoose={chooseCity}
               onrelease={(p, locked) => { if (p === page.previewing || locked) chooseCity(p); }} />
    <Info role="tabpanel" aria-labelledby="view-info" />
    <NoteList role="tabpanel" aria-labelledby="view-notes" />
    <Tabs class="views" aria-label="View" prefix="view" tabs={TABS} selected={page.view} onselect={setView} />
  </div>
</main>

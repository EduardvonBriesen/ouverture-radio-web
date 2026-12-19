<!-- The station's info, in the globe's place: the one typed, hovered or
     pointed at, else the one playing; its place, its words, its website. -->
<script lang="ts">
  import type {HTMLAttributes} from "svelte/elements";
  import {pad} from "../lib/text";
  import {page, preset, stationOf, typedPreset} from "../radio/radio.svelte";
  import FavStar from "./FavStar.svelte";

  let rest: HTMLAttributes<HTMLElement> = $props();

  let body: HTMLDivElement;
  const station = $derived(stationOf(typedPreset() ?? page.hoveredPreset ?? page.pointedPreset ?? preset()));
  const website = $derived(station && /^https?:\/\//.test(station.website ?? "") ? station.website : "");
  $effect(() => {                   // another station: from its top
    void station?.preset;
    body.scrollTop = 0;
  });

  /** A website as text: no scheme, no www., no trailing slash. */
  const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
</script>

<section id="info" class="info" {...rest}>
  <p class="info-name"><span id="info-name">{station ? `${pad(station.preset)}  ${station.name}` : "NO STATION"}</span><FavStar {station} id="info-fav" /></p>
  <div id="info-body" class="info-body" bind:this={body}>
    <p id="info-place" class="info-place">{station ? [station.city, station.continent].filter(Boolean).join(" / ") : ""}</p>
    <p id="info-text" class="info-text">{station?.description ?? ""}</p>
    <a id="info-link" class="info-link" target="_blank" rel="noopener" hidden={!website} href={website || "#"}>{website ? shortUrl(website) : ""}</a>
  </div>
</section>

<!-- The phone's lock screen (the browser build: the page plays it), and a
     headset's and the keyboard's media keys: the station playing, tuning or
     stopped (to play again from there), its title (the show, the song) over
     its name and city, or those over the radio's name, and its picture
     (artwork); nothing when the radio is off. Its keys: the page's play and
     stop, the next and the previous station (not seeking: live). -->
<script lang="ts">
  import {pad, withStation} from "../lib/text";
  import type {Station} from "../types";
  import {onKey} from "./radio.svelte";

  let {station, playing, show, artwork}: {
    /** the station on the lock screen, or none */
    station: Station | undefined;
    /** playing or tuning */
    playing: boolean;
    /** the station's title (the show, the song), "" for none */
    show: string;
    /** a station's picture (PNG data url), "" until there is one */
    artwork: (preset: number) => string;
  } = $props();

  const RETRY_MS = 500;             // the picture comes once the globe's land does
  const MEDIA = import.meta.env.MODE !== "pi" && "mediaSession" in navigator;

  let tries = $state(0);            // asked again for the picture till there is one
  let shown = {preset: null as number | null, show: "", art: false};

  $effect(() => {
    if (!MEDIA) return;
    navigator.mediaSession.playbackState = station ? (playing ? "playing" : "paused") : "none";
  });

  $effect(() => {
    if (!MEDIA) return;
    void tries;
    const preset = station?.preset ?? null;
    if (preset === shown.preset && show === shown.show && (shown.art || !station)) return;
    const src = station ? artwork(station.preset) : "";
    shown = {preset, show, art: Boolean(src)};
    const name = station ? `${pad(station.preset)} ${station.name}${station.city ? ` / ${station.city}` : ""}` : "";
    navigator.mediaSession.metadata = station ? new MediaMetadata({
      title: show ? withStation(show, station.name) : name,
      artist: show ? name : "OUVERTURE / N.RADIO",
      artwork: src ? [{src, sizes: "1024x1024", type: "image/png"}] : [],
    }) : null;
    if (station && !src) {
      const timer = setTimeout(() => tries++, RETRY_MS);
      return () => clearTimeout(timer);
    }
  });

  $effect(() => {
    if (!MEDIA) return;
    const actions: [MediaSessionAction, string][] = [
      ["play", "go"], ["pause", "pause"], ["stop", "pause"], ["nexttrack", "next"], ["previoustrack", "prev"],
    ];
    for (const [action, cmd] of actions) navigator.mediaSession.setActionHandler(action, () => onKey(cmd));
    return () => { for (const [action] of actions) navigator.mediaSession.setActionHandler(action, null); };
  });
</script>

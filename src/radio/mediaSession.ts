// The phone's lock screen (the browser build: the page plays it), and a
// headset's and the keyboard's media keys: the station playing, tuning or
// stopped (to play again from there), its title (the show, the song) over
// its name and city, or those over the radio's name, and its picture
// (artwork); nothing when the radio is off. Its keys: the page's play and
// stop, the next and the previous station (not seeking: live).

import {useEffect, useRef, useState} from "preact/hooks";
import {pad, withStation} from "../lib/text";
import type {Station} from "../types";
import {onKey} from "./radio";

const RETRY_MS = 500;               // the picture comes once the globe's land does
const MEDIA = import.meta.env.MODE !== "pi" && "mediaSession" in navigator;
const ACTIONS: [MediaSessionAction, string][] = [
  ["play", "go"], ["pause", "pause"], ["stop", "pause"], ["nexttrack", "next"], ["previoustrack", "prev"],
];

/** station: the one on the lock screen, or none; playing: or tuning; show:
 * its title (the show, the song), "" for none; artwork: a station's picture
 * (PNG data url), "" until there is one. */
export function useMediaSession(station: Station | undefined, playing: boolean, show: string,
                                artwork: (preset: number) => string) {
  const [tries, setTries] = useState(0);   // asked again for the picture till there is one
  const shown = useRef({preset: null as number | null, show: "", art: false});

  useEffect(() => {
    if (MEDIA) navigator.mediaSession.playbackState = station ? (playing ? "playing" : "paused") : "none";
  }, [station, playing]);

  useEffect(() => {
    if (!MEDIA) return;
    const preset = station?.preset ?? null;
    const was = shown.current;
    if (preset === was.preset && show === was.show && (was.art || !station)) return;
    const src = station ? artwork(station.preset) : "";
    shown.current = {preset, show, art: Boolean(src)};
    const name = station ? `${pad(station.preset)} ${station.name}${station.city ? ` / ${station.city}` : ""}` : "";
    navigator.mediaSession.metadata = station ? new MediaMetadata({
      title: show ? withStation(show, station.name) : name,
      artist: show ? name : "OUVERTURE / N.RADIO",
      artwork: src ? [{src, sizes: "1024x1024", type: "image/png"}] : [],
    }) : null;
    if (station && !src) {
      const timer = setTimeout(() => setTries(n => n + 1), RETRY_MS);
      return () => clearTimeout(timer);
    }
  }, [station, show, tries]);

  useEffect(() => {
    if (!MEDIA) return;
    for (const [action, cmd] of ACTIONS) navigator.mediaSession.setActionHandler(action, () => onKey(cmd));
    return () => { for (const [action] of ACTIONS) navigator.mediaSession.setActionHandler(action, null); };
  }, []);
}

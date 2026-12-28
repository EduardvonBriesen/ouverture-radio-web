// The dot-matrix globe (globe.ts) on its canvas, on the display's grid of
// dots (grid), with the station cities; told the station playing,
// hovered, chosen, and those others listen to: their cities blinking red; the
// station hovered (here or in the list), typed, or held by a finger, its
// listeners' handles beside its city, following it as the globe turns (over
// the page: fixed, placed each frame). Hidden, and the page works on, without WebGL. Its ref:
// artwork(preset), a station's lock screen picture.

import "./GlobeView.css";
import type {CanvasHTMLAttributes, Ref} from "preact";
import {useEffect, useImperativeHandle, useLayoutEffect, useRef, useState} from "preact/hooks";
import type {Grid} from "../display/DotMatrixDisplay";
import type {Station} from "../types";
import {cssColor, onPixels} from "../ui/layout";
import {Globe, REDUCED_MOTION, type Explored} from "./globe";

const INTRO_WAIT_MS = 6000; // the land and the stations not here by then: the page without the intro
let introduced = false; // once a page load: not when the globe moves beside the page or back
const root = document.documentElement;

/** Where the canvas goes after the intro: measured without it, before anything is painted. */
function placeAfter(canvas: HTMLCanvasElement): DOMRect {
  root.classList.remove("intro");
  const place = canvas.getBoundingClientRect();
  root.classList.add("intro");
  return place;
}

/** The page in (GlobeView.css), the canvas over all of it still; where on it the canvas goes. */
function pageIn(canvas: HTMLCanvasElement): DOMRect {
  const place = placeAfter(canvas);
  root.classList.replace("intro", "intro-out");
  return place;
}

/** The canvas to its place, on whole pixels at once: the globe on it just where it was. */
function inPlace(canvas: HTMLCanvasElement) {
  root.classList.remove("intro", "intro-out");
  onPixels(canvas)();
}

export type GlobeHandle = {
  /** A station's lock screen picture (PNG data url), "" before the land or without the globe. */
  artwork(preset: number): string;
};

type Props = Omit<CanvasHTMLAttributes<HTMLCanvasElement>, "hidden" | "ref"> & {
  stations: Station[];
  /** the station playing or tuning, or null */
  active: number | null;
  /** sound playing: the red dot blinks */
  playing: boolean;
  /** a station chosen (not a preview): a city must be nearer to be explored */
  chosen: boolean;
  /** the station hovered or typed in the list, or null: turned to */
  hovered: number | null;
  /** who listens to which station (preset: handles): their cities blink */
  listening: Record<number, string[]>;
  /** the station hovered, typed, pointed at, or held by a finger: its listeners' handles beside its city */
  labelled: number | null;
  /** a page of its own over this one (the handle asked for): the intro after it */
  covered: boolean;
  /** the display's dots, for the globe's on the same grid */
  grid: () => Grid | null;
  onExplore: (e: Explored | null, held: boolean) => void;
  onPoint: (preset: number | null) => void;
  onChoose: (preset: number) => void;
  onRelease: (preset: number) => void;
  ref?: Ref<GlobeHandle>;
};

export function GlobeView({
  stations,
  active,
  playing,
  chosen,
  hovered,
  listening,
  labelled,
  covered,
  grid,
  onExplore,
  onPoint,
  onChoose,
  onRelease,
  ref,
  ...rest
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [globe, setGlobe] = useState<Globe | null>(null);
  const [failed, setFailed] = useState(false);
  // the props as they are when the globe calls back
  const props = useRef({grid, onExplore, onPoint, onChoose, onRelease, listening, labelled});
  props.current = {grid, onExplore, onPoint, onChoose, onRelease, listening, labelled};
  const labels = useRef<HTMLSpanElement>(null);

  // before the first paint: the page hidden, the globe alone (not where another view is shown)
  useLayoutEffect(() => {
    if (!introduced && !REDUCED_MOTION.matches && canvas.current!.clientWidth) root.classList.add("intro");
    introduced = true;
    return () => root.classList.remove("intro", "intro-out");
  }, []);

  useEffect(() => {
    let g: Globe;
    try {
      g = new Globe(canvas.current!, {
        colors: {on: cssColor("--lcd"), off: cssColor("--lcd-off"), selected: cssColor("--sel")},
        pitch: () => props.current.grid()?.pitch ?? 4,
        origin: () => props.current.grid() ?? {x: 0, y: 0},
      });
    } catch (error) {
      // the page works without it
      console.error("globe:", error);
      setFailed(true);
      root.classList.remove("intro");
      return;
    }
    g.onExplore = (e, held) => props.current.onExplore(e, held);
    g.onPoint = preset => props.current.onPoint(preset);
    g.onChoose = preset => props.current.onChoose(preset);
    g.onRelease = preset => props.current.onRelease(preset);
    g.onPlaces = places => {
      const label = labels.current!;
      const {labelled: preset, listening} = props.current;
      const place = places.find(p => preset != null && p.presets.includes(preset));
      const text = place ? (listening[preset!] ?? []).map(h => `@${h}`).join(" ") : "";
      if (label.textContent !== text) label.textContent = text;
      if (place) label.style.translate = `${place.x}px ${place.y}px`;
    };
    if (!g.gl) root.classList.remove("intro");
    setGlobe(g);
    return () => g.destroy();
  }, []);
  // before the paint: the page over it gone, the globe not seen without the intro first
  useLayoutEffect(() => {
    if (!globe || covered || !root.classList.contains("intro")) return;
    const el = canvas.current!;
    globe.startIntro(
      () => placeAfter(el),
      () => pageIn(el),
      () => inPlace(el),
    );
    const wait = setTimeout(() => globe.skipIntro(), INTRO_WAIT_MS);
    // a click, not the press: by then no key of the page shown under the finger is pressed with it
    const begun = performance.now();
    const press = (e: MouseEvent) => {
      if (e.timeStamp > begun) globe.hurryIntro(); // not the click that closed the page over it
    };
    addEventListener("click", press);
    return () => {
      clearTimeout(wait);
      removeEventListener("click", press);
    };
  }, [globe, covered]);
  useEffect(() => onPixels(canvas.current!), []);

  useEffect(() => {
    globe?.setStations(stations);
  }, [globe, stations]);
  useEffect(() => {
    globe?.setActive(active);
  }, [globe, active]);
  useEffect(() => {
    globe?.setPlaying(playing);
  }, [globe, playing]);
  useEffect(() => {
    globe?.setChosen(chosen);
  }, [globe, chosen]);
  useEffect(() => {
    globe?.hover(hovered);
  }, [globe, hovered]);
  const heard = Object.keys(listening).map(Number);
  useEffect(() => {
    globe?.setHeard(heard);
  }, [globe, heard.join()]);

  useImperativeHandle(ref, () => ({artwork: preset => globe?.artwork(preset) ?? ""}), [globe]);

  return (
    <>
      <canvas class="globe" hidden={failed} {...rest} ref={canvas} />
      <span class="globe-label" aria-hidden="true" ref={labels} />
    </>
  );
}

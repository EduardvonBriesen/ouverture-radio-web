// The dot-matrix globe (globe.ts) on its canvas, on the display's grid of
// dots (grid), with the station cities; told the station playing,
// hovered, chosen, and those others listen to. Hidden, and the page works on, without WebGL. Its ref:
// artwork(preset), a station's lock screen picture.

import "./GlobeView.css";
import type {CanvasHTMLAttributes, Ref} from "preact";
import {useEffect, useImperativeHandle, useRef, useState} from "preact/hooks";
import type {Grid} from "../display/DotMatrixDisplay";
import type {Station} from "../types";
import {cssColor, onPixels} from "../ui/layout";
import {Globe, type Explored} from "./globe";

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
  /** the stations others listen to: their cities' dots larger */
  heard: number[];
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
  heard,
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
  const props = useRef({grid, onExplore, onPoint, onChoose, onRelease});
  props.current = {grid, onExplore, onPoint, onChoose, onRelease};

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
      return;
    }
    g.onExplore = (e, held) => props.current.onExplore(e, held);
    g.onPoint = preset => props.current.onPoint(preset);
    g.onChoose = preset => props.current.onChoose(preset);
    g.onRelease = preset => props.current.onRelease(preset);
    setGlobe(g);
    return () => g.destroy();
  }, []);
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
  useEffect(() => {
    globe?.setHeard(heard);
  }, [globe, heard.join()]);

  useImperativeHandle(ref, () => ({artwork: preset => globe?.artwork(preset) ?? ""}), [globe]);

  return <canvas class="globe" hidden={failed} {...rest} ref={canvas} />;
}

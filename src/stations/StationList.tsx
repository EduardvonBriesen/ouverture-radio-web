// The station list, the filters let through: a station hovered or focused
// is shown as such (on the globe, in the info), and, with a mouse, played
// while none is chosen; the mouse near the list's top or bottom scrolls it.
// A line when none is shown, and messages over its end.

import {useEffect, useRef} from "preact/hooks";
import {emptyText, page, passes, preset, preview, radio, scrollToStation, typedPreset} from "../radio/radio";
import {StationRow} from "./StationRow";

const EDGE_PX = 40; // the mouse this near the list's top or bottom scrolls it
const EDGE_SPEED = 500; // px a second at the very edge

const presetAt = (event: Event) =>
  Number((event.target as Element).closest<HTMLElement>(".station")?.dataset.preset) || null;

export function StationList() {
  const list = useRef<HTMLOListElement>(null);
  const stations = page.state?.stations ?? [];
  const typed = typedPreset();
  const playing = radio() ? preset() : null;

  // a station typed is shown as one hovered: brought into view
  useEffect(() => {
    if (typed != null) scrollToStation(typed);
  }, [typed]);
  useEffect(() => {
    const p = page.scrollTo?.preset;
    if (p != null) list.current!.querySelector(`.station[data-preset="${p}"]`)?.scrollIntoView({block: "nearest"});
  }, [page.scrollTo]);
  // the filters changed: from the top
  useEffect(() => {
    list.current!.scrollTop = 0;
  }, [page.continent, page.favoritesOnly]);

  function hover(event: Event) {
    const p = presetAt(event);
    if (p) page.hoveredPreset = p;
  }

  // the mouse near an edge: scrolled, faster the nearer, a frame at a time
  const edgeScroll = useRef({speed: 0, last: 0, frame: 0});
  useEffect(() => () => cancelAnimationFrame(edgeScroll.current.frame), []);
  function step(now: number) {
    const e = edgeScroll.current;
    if (!e.speed) return;
    const dt = Math.min(0.1, (now - e.last) / 1000);
    e.last = now;
    list.current!.scrollTop += e.speed * dt;
    e.frame = requestAnimationFrame(step);
  }
  function edge(event: PointerEvent) {
    // a mouse only: a finger scrolls the list itself
    if (event.pointerType !== "mouse") return;
    const e = edgeScroll.current,
      el = list.current!;
    const box = el.getBoundingClientRect();
    const top = event.clientY - box.top,
      bottom = box.bottom - event.clientY;
    const speed =
      top < EDGE_PX && el.scrollTop > 0
        ? -EDGE_SPEED * (1 - top / EDGE_PX)
        : bottom < EDGE_PX
          ? EDGE_SPEED * (1 - bottom / EDGE_PX)
          : 0;
    if (speed && !e.speed) {
      e.last = performance.now();
      e.frame = requestAnimationFrame(step);
    }
    e.speed = speed;
  }

  return (
    <div class="list">
      <ol
        id="stations"
        class="stations"
        aria-label="Stations"
        ref={list}
        onMouseOver={hover}
        onFocusIn={hover}
        onMouseLeave={() => {
          page.hoveredPreset = null;
        }}
        onFocusOut={() => {
          page.hoveredPreset = null;
        }}
        onPointerOver={e => {
          const p = presetAt(e);
          if (e.pointerType === "mouse" && p) preview(p);
        }}
        onPointerMove={edge}
        onPointerLeave={e => {
          edgeScroll.current.speed = 0;
          if (e.pointerType === "mouse") preview(null);
        }}
      >
        {stations.map(station => {
          const explored = page.explore?.preset === station.preset;
          return (
            <StationRow
              key={station.preset}
              station={station}
              hidden={!passes(station)}
              selected={playing === station.preset}
              typed={typed === station.preset}
              pointed={page.pointedPreset === station.preset}
              explored={explored}
              locked={explored && Boolean(page.explore?.locked)}
            />
          );
        })}
      </ol>
      <p id="stations-empty" class="stations-empty" hidden={!page.state || stations.some(passes)}>
        {emptyText()}
      </p>
      <output id="message" class="message">
        {page.message}
      </output>
    </div>
  );
}

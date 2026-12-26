// The page's layout, measured: the keys spread on the grid of characters,
// the canvases on whole screen pixels, the page as high as what is visible,
// the text's dot on whole screen pixels. index.html sets the first values
// before the first paint: keep in step.

import type {Grid} from "../display/DotMatrixDisplay";
import {screenGrid, textDot} from "../display/matrix";

/** A row's keys spread over it as justified monospaced text: every gap
 * whole characters (the wider gaps first), so each key's text stays on the
 * page's grid of characters (a character: 6 of the font's 8 dots an em). */
function spread(row: HTMLElement) {
  const keys = ([...row.children] as HTMLElement[]).filter(k => k.getClientRects().length); // not hidden, nor by CSS
  keys.forEach(k => {
    k.style.marginLeft = "";
  });
  const ch = (parseFloat(getComputedStyle(row).fontSize) * 6) / 8;
  const chars = (el: Element) => Math.round(el.getBoundingClientRect().width / ch);
  const gaps = keys.length - 1;
  if (gaps < 1) return;
  const free = Math.max(0, chars(row) - keys.reduce((n, k) => n + chars(k), 0));
  keys.slice(1).forEach((k, i) => {
    k.style.marginLeft = `${Math.floor(free / gaps) + (i < free % gaps ? 1 : 0)}ch`;
  });
}

/** A row of keys spread (spread), again whenever it or a key changes size
 * (the window, the font loaded, a label) or keys come and go. A ref callback
 * (ref={justify}: applied once, the cleanup when the row goes). */
export const justify = (row: HTMLElement | null) => {
  if (!row) return;
  const sizes = new ResizeObserver(() => spread(row)); // a margin changes no size: no loop
  const observe = () => {
    sizes.disconnect();
    for (const el of [row, ...row.children]) sizes.observe(el);
  };
  const keys = new MutationObserver(observe);
  keys.observe(row, {childList: true});
  observe();
  return () => {
    sizes.disconnect();
    keys.disconnect();
  };
};

type Place = (left: number, top: number) => [number, number];

/** The nearest screen pixel: a canvas's dots on the screen's (sharp, and the
 * display's and the globe's on one grid). */
const onePixel: Place = (left, top) => {
  const dpr = window.devicePixelRatio || 1;
  return [Math.round(left * dpr) / dpr, Math.round(top * dpr) / dpr];
};

/** The nearest dot of the display's grid (pitch: CSS px, as the globe
 * rounds it); no grid yet, the nearest pixel. */
export const gridDot =
  (grid: Grid | null, dpr = window.devicePixelRatio || 1): Place =>
  (left, top) => {
    if (!grid) return onePixel(left, top);
    const step = screenGrid(grid.pitch, dpr).pitch / dpr;
    const near = (v: number, origin: number) => origin + Math.round((v - origin) / step) * step;
    return [near(left, grid.x), near(top, grid.y)];
  };

/** Move an element by a little so that its top left falls where place puts
 * it, wherever the layout above leaves it. */
function snap(el: HTMLElement, place: Place) {
  const box = el.getBoundingClientRect();
  const [x = 0, y = 0] = (el.style.translate || "0px").split(" ").map(parseFloat);
  const [left, top] = [box.left - x, box.top - y]; // where the layout puts it
  const [toLeft, toTop] = place(left, top);
  // there already: none, not 0px (what is fixed in it, as the globe in its intro, would be placed in it, not on the screen)
  const translate = toLeft === left && toTop === top ? "" : `${toLeft - left}px ${toTop - top}px`;
  if (translate !== el.style.translate) el.style.translate = translate; // there already (or hidden): no style change
}

const SNAP_MS = 500; // the layout above may move it (a message, the font)

/** An element kept on whole screen pixels (or where place puts it: the
 * display's grid, gridDot): now, on a resize, and every SNAP_MS while the
 * page is visible; the cleanup returned (for an effect). */
export const onPixels = (el: HTMLElement, place: () => Place = () => onePixel) => {
  const again = () => snap(el, place());
  again();
  const timer = setInterval(() => {
    if (!document.hidden) again();
  }, SNAP_MS);
  window.addEventListener("resize", again);
  return () => {
    clearInterval(timer);
    window.removeEventListener("resize", again);
  };
};

/** A scrolled box's content shown on whole font dots: moved by what the
 * scroll is past one (in --scroll-off: StationList.css, styles/global.css), the scroll itself left
 * free (set, it would fight a trackpad's momentum). */
export function scrollOnDots(el: HTMLElement, dot = textDot()) {
  const off = el.scrollTop - Math.round(el.scrollTop / dot) * dot;
  el.style.setProperty("--scroll-off", `${off}px`);
}

/** The element's vertical middle (client CSS px) in a property of the root
 * (CSS lines something else up with it): now, and again whenever it or
 * the page moves it (a resize, the font loaded); the cleanup returned. Hidden
 * (CONFIG shown instead, App.css): left as it was, not collapsed to 0. */
export const followMiddle = (el: HTMLElement, name: string) => {
  const set = () => {
    const box = el.getBoundingClientRect();
    if (!box.height) return;
    document.documentElement.style.setProperty(name, `${box.top + box.height / 2}px`);
  };
  const sizes = new ResizeObserver(set);
  sizes.observe(el);
  sizes.observe(document.body);
  void document.fonts?.ready.then(set);
  return () => sizes.disconnect();
};

/** A colour token (styles/tokens.css: --lcd), for a canvas. */
export const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A text field is typed in (a phone's keyboard may be up). */
export const typing = () => document.activeElement?.matches("input, textarea") ?? false;

/** The page as high as what is visible: vh/dvh do not match it everywhere (a
 * phone's address bar), so the list would not end at the screen's bottom. Not
 * while a field is typed in: a phone's keyboard would squeeze the whole page
 * into what it leaves; the page stays, the browser scrolls the field into
 * view, and back after. */
export function fitHeight() {
  if (typing()) return;
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0); // scrolled for the keyboard
  const height = window.visualViewport?.height ?? window.innerHeight;
  document.body.style.height = `${Math.round(height)}px`;
  document.documentElement.style.setProperty("--screen-h", `${Math.round(height)}px`);
}

/** The text font's dot is 1/8 em: about 1.5 CSS px, rounded to screen pixels,
 * so the dots stay sharp squares (2 px on a plain screen, 1.5 on a 2x one). */
export function fitText() {
  const root = document.documentElement.style,
    dot = textDot();
  root.setProperty("--dot", `${dot}px`);
  // the head's red dot as the mouse's (the display's pitch: two text dots)
  const red = redDot(2 * dot);
  root.setProperty("--red-dot", red.url);
  root.setProperty("--red-dot-size", `${red.size}px`);
}

/** The globe's red dot as it is 2x2 on the display's grid (pitch: CSS px):
 * four dots and the gaps between, in --sel; an SVG data url, its side and
 * its step in CSS px, as the globe rounds them (GridCursor.tsx). */
export function redDot(gridPitch: number, dpr = window.devicePixelRatio || 1) {
  const {pitch, side} = screenGrid(gridPitch, dpr); // device pixels
  const size = pitch + side;
  const rects = [0, pitch].flatMap(y =>
    [0, pitch].map(x => `<rect x='${x}' y='${y}' width='${side}' height='${side}'/>`),
  );
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size / dpr}' height='${size / dpr}' viewBox='0 0 ${size} ${size}' fill='${cssColor("--sel")}'>${rects.join("")}</svg>`;
  return {url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, size: size / dpr, pitch: pitch / dpr};
}

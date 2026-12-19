// The page's layout, measured: the keys spread on the grid of characters,
// the canvases on whole screen pixels, the page as high as what is visible,
// the text's dot on whole screen pixels. index.html sets the first values
// before the first paint: keep in step.

import {screenGrid, textDot} from "../display/matrix";

/** A row's keys spread over it as justified monospaced text: every gap
 * whole characters (the wider gaps first), so each key's text stays on the
 * page's grid of characters (a character: 6 of the font's 8 dots an em). */
function spread(row: HTMLElement) {
  const keys = ([...row.children] as HTMLElement[]).filter(k => k.getClientRects().length); // not hidden, nor by style.css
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

/** Move an element by under a screen pixel so that its top left falls on
 * one: a canvas's dots on the screen's pixels (sharp, and the display's and
 * the globe's on one grid), wherever the layout above leaves it. */
function snapToPixels(el: HTMLElement) {
  const dpr = window.devicePixelRatio || 1;
  const box = el.getBoundingClientRect();
  const [x = 0, y = 0] = (el.style.translate || "0px").split(" ").map(parseFloat);
  const off = (v: number) => (Math.round(v * dpr) - v * dpr) / dpr;
  const translate = `${x + off(box.left)}px ${y + off(box.top)}px`;
  if (translate !== el.style.translate) el.style.translate = translate; // on its pixels already (or hidden): no style change
}

const SNAP_MS = 500; // the layout above may move it (a message, the font)

/** An element kept on whole screen pixels: now, on a resize, and every
 * SNAP_MS while the page is visible; the cleanup returned (for an effect). */
export const onPixels = (el: HTMLElement) => {
  const snap = () => snapToPixels(el);
  snap();
  const timer = setInterval(() => {
    if (!document.hidden) snap();
  }, SNAP_MS);
  window.addEventListener("resize", snap);
  return () => {
    clearInterval(timer);
    window.removeEventListener("resize", snap);
  };
};

/** The element's vertical middle (client CSS px) in a property of the root
 * (style.css lines something else up with it): now, and again whenever it or
 * the page moves it (a resize, the font loaded); the cleanup returned. */
export const followMiddle = (el: HTMLElement, name: string) => {
  const set = () => {
    const box = el.getBoundingClientRect();
    document.documentElement.style.setProperty(name, `${box.top + box.height / 2}px`);
  };
  const sizes = new ResizeObserver(set);
  sizes.observe(el);
  sizes.observe(document.body);
  void document.fonts?.ready.then(set);
  return () => sizes.disconnect();
};

/** A colour of style.css's :root (--lcd), for a canvas. */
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
  document.documentElement.style.setProperty("--dot", `${textDot()}px`);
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

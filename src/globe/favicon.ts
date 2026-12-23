// The tab's icon: the page's globe, small, as it turns, with the station
// playing as the red dot. 10x10 square pixels on a 32x32 canvas (2-pixel
// squares, 1-pixel gaps: whole pixels of a 16x16 icon at 2x), drawn from
// the globe's turn and land, and set as the favicon a few times a second.
// It keeps the globe turning while the tab is hidden (the page's frames stop
// then; timers go on, a second or more apart) or the page has no WebGL. Until it starts, and without
// JavaScript, the icon is favicon.svg.
//
// Also the phone's lock screen picture of a station (artwork): the same
// globe, as fine as a phone's page shows it, turned to the station, its
// red dot (2x2, as the page's) in the middle; plain
// (the land unshaded, no other cities).

import {REDUCED_MOTION, rotationFor, type Globe, type GlobeColors} from "./globe";

type Rgb = [number, number, number];

const SIZE = 32,
  DOTS = 10;
const ART_SIZE = 1024,
  ART_DOTS = 128; // the lock screen's: 8-pixel squares, the globe 56 dots in radius as a phone's page's (about 53-58)
const ART_GLOBE = 0.88; // its globe's size, of the picture: a margin round it
const EVERY_MS = 200; // while the tab is shown; hidden, as allowed

function rgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const scale = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];

/** Where dot (i, j) of dots x dots goes on size x size: whole pixels, a
 * square two thirds of the pitch (2 of 3 at 32x32), the rest the gap. */
function cell(size: number, dots: number, i: number, j: number) {
  const pitch = Math.floor(size / dots),
    side = Math.round((pitch * 2) / 3);
  const margin = (size - dots * pitch + pitch - side) >> 1;
  return {x: margin + i * pitch, y: margin + j * pitch, side};
}

export class GlobeIcon {
  globe: Globe;
  on: Rgb;
  bright: Rgb;
  off: string;
  red: Rgb;
  blink: {period: number; on: number};
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  url: string;
  link!: HTMLLinkElement;
  timer: ReturnType<typeof setInterval> | undefined;

  /**
   * @param {object} globe   the page's Globe: rotation(), selected(), stations, isLand(), advance()
   * @param {{on: string, off: string, selected: string}} colors
   * @param {{period: number, on: number}} blink  the red dot's blink, seconds
   */
  constructor(globe: Globe, colors: GlobeColors, blink: {period: number; on: number}) {
    this.globe = globe;
    this.on = rgb(colors.on);
    this.bright = [255, 255, 255]; // a city: white, as the page's globe
    this.off = css(rgb(colors.off));
    this.red = rgb(colors.selected);
    this.blink = blink;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext("2d")!;
    this.url = "";
  }

  start() {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]') || document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.removeAttribute("sizes");
    document.head.append(link);
    this.link = link;
    this.update();
    this.timer = setInterval(() => this.update(), EVERY_MS);
  }

  stop() {
    clearInterval(this.timer);
  }

  update() {
    const now = performance.now();
    // no frames turning the globe (the tab hidden, or no WebGL): turn it here
    if (now - this.globe.last > 4 * EVERY_MS) this.globe.advance(now);
    this.draw(now);
    const url = this.canvas.toDataURL("image/png");
    if (url !== this.url) this.link.href = this.url = url;
  }

  draw(now: number) {
    const {ctx, globe} = this;
    const m = globe.rotation(); // view -> world, column-major
    const selected = globe.selected();
    this.paint(ctx, SIZE, DOTS, m, selected, {fill: 1, rounded: true, plain: false, cities: false});
    // the red dot in the middle (the top left of the four), as favicon.svg
    const centre = cell(SIZE, DOTS, DOTS / 2 - 1, DOTS / 2 - 1);
    ctx.fillStyle = css(this.red);
    ctx.fillRect(centre.x, centre.y, centre.side, centre.side);

    // the red dot: the pixel the station falls in (world -> view: m transposed)
    if (selected < 0) return;
    const v = globe.stations[selected].vector;
    const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
    const y = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
    const z = m[6] * v[0] + m[7] * v[1] + m[8] * v[2];
    if (z <= 0) return;
    const i = Math.min(DOTS - 1, Math.floor(((x + 1) / 2) * DOTS));
    const j = Math.min(DOTS - 1, Math.floor(((1 - y) / 2) * DOTS));
    // blinking like the page's on the city playing; steady else, and while
    // hidden, as updates come seldom then
    const shown =
      document.hidden ||
      !globe.playingAt(selected) ||
      REDUCED_MOTION.matches ||
      (now / 1000 / this.blink.period) % 1 < this.blink.on;
    const dot = cell(SIZE, DOTS, i, j);
    ctx.fillStyle = css(shown ? this.red : scale(this.red, 0.18));
    ctx.fillRect(dot.x, dot.y, dot.side, dot.side);
  }

  /** A station's lock screen picture, as a PNG data url: the globe turned to
   * it (as the page's turns to the station playing), the red dot on it. */
  artwork(preset: number): string {
    const index = this.globe.index.get(preset);
    if (index == null) return "";
    const {lat, lon} = this.globe.stations[index];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = ART_SIZE;
    const ctx = canvas.getContext("2d")!;
    // square: the lock screen rounds it as it likes
    this.paint(ctx, ART_SIZE, ART_DOTS, rotationFor(lon, lat), index, {
      fill: ART_GLOBE,
      rounded: false,
      plain: true,
      cities: false,
    });
    // the station faces us: the four dots round the middle
    ctx.fillStyle = css(this.red);
    for (const i of [ART_DOTS / 2 - 1, ART_DOTS / 2])
      for (const j of [ART_DOTS / 2 - 1, ART_DOTS / 2]) {
        const dot = cell(ART_SIZE, ART_DOTS, i, j);
        ctx.fillRect(dot.x, dot.y, dot.side, dot.side);
      }
    return canvas.toDataURL("image/png");
  }

  /** The globe as dots x dots on a black size x size (rounded corners or
   * not), turned by m (view -> world), `fill` of it across: land lit and
   * shaded to the edge; plain, unshaded. Cities bright, all but the station
   * `selected` (an index, or -1: the red dot goes there), unless `cities`
   * is false (none shown, not even it - the tab icon's a red dot alone). */
  paint(
    ctx: CanvasRenderingContext2D,
    size: number,
    dots: number,
    m: number[],
    selected: number,
    {fill, rounded, plain, cities}: {fill: number; rounded: boolean; plain: boolean; cities: boolean},
  ) {
    const {globe} = this;
    const stations = globe.stations;
    const cellAngle = 2 / dots / fill; // a pixel, as an angle at the middle

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#000";
    if (rounded && ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(0, 0, size, size, (size * 6) / 32);
      ctx.fill();
    } else {
      ctx.fillRect(0, 0, size, size);
    }

    for (let j = 0; j < dots; j++) {
      for (let i = 0; i < dots; i++) {
        const px = (((i + 0.5) / dots) * 2 - 1) / fill,
          py = (1 - ((j + 0.5) / dots) * 2) / fill;
        const rr = px * px + py * py;
        if (rr > 1) continue;
        const pz = Math.sqrt(1 - rr);
        const wx = m[0] * px + m[3] * py + m[6] * pz;
        const wy = m[1] * px + m[4] * py + m[7] * pz;
        const wz = m[2] * px + m[5] * py + m[8] * pz;
        const shade = plain ? 1 : 0.3 + 0.7 * pz;
        const land = globe.isLand(Math.asin(Math.max(-1, Math.min(1, wy))), Math.atan2(wx, wz));
        const near = (cellAngle / Math.max(pz, 0.3)) * 0.5;
        let city = false;
        for (let k = 0; cities && !city && k < stations.length; k++) {
          if (k === selected) continue;
          const v = stations[k].vector;
          city = Math.acos(Math.max(-1, Math.min(1, wx * v[0] + wy * v[1] + wz * v[2]))) < near;
        }
        ctx.fillStyle = city ? css(this.bright) : land ? css(scale(this.on, shade)) : this.off;
        const dot = cell(size, dots, i, j);
        ctx.fillRect(dot.x, dot.y, dot.side, dot.side);
      }
    }
  }
}

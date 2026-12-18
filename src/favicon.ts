// The tab's icon: the page's globe, small, as it turns, with the station
// playing as the red dot. 10x10 square pixels on a 32x32 canvas (2-pixel
// squares, 1-pixel gaps: whole pixels of a 16x16 icon at 2x), drawn from
// the globe's turn and land, and set as the favicon a few times a second.
// It keeps the globe turning while the tab is hidden (the page's frames stop
// then; timers go on, a second or more apart) or the page has no WebGL. Until it starts, and without
// JavaScript, the icon is favicon.svg.

import type {Globe, GlobeColors} from "./globe";

type Rgb = [number, number, number];

const SIZE = 32, DOTS = 10, PITCH = 3, SIDE = 2;
const MARGIN = (SIZE - DOTS * PITCH + PITCH - SIDE) >> 1;
const EVERY_MS = 200;             // while the tab is shown; hidden, as allowed

function rgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", ""), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const scale = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];

export class GlobeIcon {
  globe: Globe;
  on: Rgb;
  off: string;
  red: Rgb;
  blink: {period: number; on: number};
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  url: string;
  link!: HTMLLinkElement;

  /**
   * @param {object} globe   the page's Globe: rotation(), selected(), stations, isLand(), advance()
   * @param {{on: string, off: string, selected: string}} colors
   * @param {{period: number, on: number}} blink  the red dot's blink, seconds
   */
  constructor(globe: Globe, colors: GlobeColors, blink: {period: number; on: number}) {
    this.globe = globe;
    this.on = rgb(colors.on);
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
    setInterval(() => this.update(), EVERY_MS);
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
    const m = globe.rotation();                     // view -> world, column-major
    const selected = globe.selected();
    const stations = globe.stations;
    const cellAngle = 2 / DOTS;                     // a pixel, as an angle at the middle

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = "#000";
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(0, 0, SIZE, SIZE, 6);
      ctx.fill();
    } else {
      ctx.fillRect(0, 0, SIZE, SIZE);
    }

    for (let j = 0; j < DOTS; j++) {
      for (let i = 0; i < DOTS; i++) {
        const px = (i + 0.5) / DOTS * 2 - 1, py = 1 - (j + 0.5) / DOTS * 2;
        const rr = px * px + py * py;
        if (rr > 1) continue;
        const pz = Math.sqrt(1 - rr);
        const wx = m[0] * px + m[3] * py + m[6] * pz;
        const wy = m[1] * px + m[4] * py + m[7] * pz;
        const wz = m[2] * px + m[5] * py + m[8] * pz;
        const shade = 0.3 + 0.7 * pz;
        let lit = globe.isLand(Math.asin(Math.max(-1, Math.min(1, wy))), Math.atan2(wx, wz));
        const near = cellAngle / Math.max(pz, 0.3) * 0.5;
        for (let k = 0; !lit && k < stations.length; k++) {
          if (k === selected) continue;
          const v = stations[k].vector;
          lit = Math.acos(Math.max(-1, Math.min(1, wx * v[0] + wy * v[1] + wz * v[2]))) < near;
        }
        // the red dot in the middle (the top left of the four), as favicon.svg
        const centre = i === DOTS / 2 - 1 && j === DOTS / 2 - 1;
        ctx.fillStyle = centre ? css(this.red) : lit ? css(scale(this.on, shade)) : this.off;
        ctx.fillRect(MARGIN + i * PITCH, MARGIN + j * PITCH, SIDE, SIDE);
      }
    }

    // the red dot: the pixel the station falls in (world -> view: m transposed)
    if (selected < 0) return;
    const v = stations[selected].vector;
    const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
    const y = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
    const z = m[6] * v[0] + m[7] * v[1] + m[8] * v[2];
    if (z <= 0) return;
    const i = Math.min(DOTS - 1, Math.floor((x + 1) / 2 * DOTS));
    const j = Math.min(DOTS - 1, Math.floor((1 - y) / 2 * DOTS));
    // blinking like the page's; steady while hidden, as updates come seldom then
    const shown = document.hidden ||
      (now / 1000 / this.blink.period) % 1 < this.blink.on;
    ctx.fillStyle = css(shown ? this.red : scale(this.red, 0.18));
    ctx.fillRect(MARGIN + i * PITCH, MARGIN + j * PITCH, SIDE, SIDE);
  }
}

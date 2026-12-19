// The dot-matrix display: two lines of 5x7 text on a canvas, in square
// pixels like the Ouverture's LCD. A line too long for the display scrolls
// a dot at a time, with a pause at the start.

import {textColumns, toDisplayText} from "./font";

const ROWS = 17;              // a dot row, line 1 (7), a gap, line 2 (7), a dot row
const LINE_TOP = [1, 9];      // first dot row of each line
const PIXEL = 0.82;           // pixel side, of the pitch: a thin gap between
const SCROLL_MS = 45;         // one dot further every SCROLL_MS
const SCROLL_GAP = 18;        // blank columns before the text comes round again
const SCROLL_HOLD = 30;       // steps to wait at the start

/** The text's dot, CSS px: about 1.5, whole screen pixels (the page's font is
 * 8 of them an em; index.html sets it first: keep in step). */
export const textDot = (dpr = window.devicePixelRatio || 1) => Math.max(1, Math.round(1.5 * dpr)) / dpr;

/**
 * Pitch and pixel side in whole screen (device) pixels, so that every pixel
 * of the display and the globe is the same size, with the same gap.
 * @param {number} pitch  the pitch wanted, CSS px
 * @returns {{pitch: number, side: number}}  device pixels
 */
export function screenGrid(pitch: number, dpr = window.devicePixelRatio || 1): {pitch: number; side: number} {
  const device = Math.max(2, Math.round(pitch * dpr));
  const gap = Math.max(1, Math.round(device * (1 - PIXEL)));
  return {pitch: device, side: device - gap};
}

interface Line { text: string; columns: number[]; offset: number; hold: number }

interface Colors { on: string; off: string }

export class DotMatrix {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  colors: Colors;
  pitch: number;
  cols: number;
  lines: Line[];
  corner: number[] = [];      // a word at the first line's right end, over it
  timer: ReturnType<typeof setInterval>;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{on: string, off: string}} colors  lit and unlit dots
   */
  constructor(canvas: HTMLCanvasElement, colors: Colors) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.colors = colors;
    this.pitch = 4;           // CSS pixels from one dot to the next
    this.cols = 96;
    this.lines = [0, 1].map(() => ({text: "", columns: [], offset: 0, hold: 0}));
    this.resize();
    this.timer = setInterval(() => this.step(), SCROLL_MS);
  }

  /** Stop scrolling (the canvas is gone). */
  destroy() {
    clearInterval(this.timer);
  }

  /** Fit the dots to the canvas's width (call when the window resizes). */
  resize() {
    const width = this.canvas.getBoundingClientRect().width;
    const dpr = window.devicePixelRatio || 1;
    // CSS px: two of the text's dots, so the display's dots and the text's
    // share a grid (a character of the page's is three of the display's)
    this.pitch = 2 * textDot(dpr);
    // as many whole dots as fit (the layout's widths are rounded to 1/64 px)
    this.cols = Math.floor(width / this.pitch + 0.02);
    this.canvas.style.height = `${ROWS * this.pitch}px`;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(ROWS * this.pitch * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  /** Show text on line 0 or 1. */
  setLine(n: number, text: string) {
    const line = this.lines[n];
    text = toDisplayText(text);
    if (line.text === text) return;
    Object.assign(line, {text, columns: textColumns(text), offset: 0, hold: SCROLL_HOLD});
    this.draw();
  }

  /** Show a word at the first line's right end, over the line ("" for none). */
  setCorner(text: string) {
    const columns = text ? [0, 0, ...textColumns(toDisplayText(text))] : [];   // a gap before it
    if (columns.join() === this.corner.join()) return;
    this.corner = columns;
    this.draw();
  }

  /** The first line cut short, with "...", to leave the corner's word its
   * room (not scrolled meanwhile); null when it fits beside it. */
  cut(): number[] | null {
    const line = this.lines[0], room = this.cols - this.corner.length;
    if (!this.corner.length || line.columns.length <= room) return null;
    for (let n = line.text.length; n > 0; n--) {
      const columns = textColumns(`${line.text.slice(0, n).trimEnd()}...`);
      if (columns.length <= room) return columns;
    }
    return [];
  }

  scrolls(line: Line) {
    return line.columns.length > this.cols;
  }

  /** The dot column of a line at display column x. */
  columnAt(line: Line, x: number) {
    if (!this.scrolls(line)) return line.columns[x] || 0;
    const i = (x + line.offset) % (line.columns.length + SCROLL_GAP);
    return line.columns[i] || 0;
  }

  step() {
    let moved = false;
    for (const line of this.lines) {
      if (!this.scrolls(line)) continue;
      if (line.hold > 0) { line.hold--; continue; }
      line.offset = (line.offset + 1) % (line.columns.length + SCROLL_GAP);
      if (line.offset === 0) line.hold = SCROLL_HOLD;
      moved = true;
    }
    if (moved) this.draw();
  }

  /** Where the dots start, CSS px into the canvas: centred, on a screen
   * pixel, as the pitch and side are whole ones (0 when the page is whole
   * characters wide: three dots each). */
  left() {
    const dpr = window.devicePixelRatio || 1;
    return Math.round((this.canvas.getBoundingClientRect().width - this.cols * this.pitch) / 2 * dpr) / dpr;
  }

  draw() {
    const {ctx, pitch, cols} = this;
    const width = this.canvas.getBoundingClientRect().width;
    const dpr = window.devicePixelRatio || 1;
    const grid = screenGrid(pitch, dpr);
    const size = grid.side / dpr;
    const x0 = this.left();
    ctx.clearRect(0, 0, width, ROWS * pitch);
    const cut = this.cut();
    for (let x = 0; x < cols; x++) {
      const bits = this.lines.map(line => this.columnAt(line, x));
      if (cut) bits[0] = cut[x] || 0;
      const corner = x - (cols - this.corner.length);
      if (corner >= 0) bits[0] = this.corner[corner];
      for (let y = 0; y < ROWS; y++) {
        ctx.fillStyle = this.isLit(bits, y) ? this.colors.on : this.colors.off;
        ctx.fillRect(x0 + x * pitch, y * pitch, size, size);
      }
    }
  }

  isLit(bits: number[], y: number) {
    for (let n = 0; n < LINE_TOP.length; n++) {
      const row = y - LINE_TOP[n];
      if (row >= 0 && row < 7) return (bits[n] >> row) & 1;
    }
    return 0;
  }
}

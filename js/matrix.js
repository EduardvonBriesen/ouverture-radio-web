// The dot-matrix display: two lines of 5x7 text on a canvas. A line too
// long for the display scrolls a dot at a time, with a pause at the start.

import {textColumns, toDisplayText} from "./font.js";

const ROWS = 17;              // a dot row, line 1 (7), a gap, line 2 (7), a dot row
const LINE_TOP = [1, 9];      // first dot row of each line
const DOT = 0.36;             // dot radius, of the pitch
const SCROLL_MS = 45;         // one dot further every SCROLL_MS
const SCROLL_GAP = 18;        // blank columns before the text comes round again
const SCROLL_HOLD = 30;       // steps to wait at the start

export class DotMatrix {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{on: string, off: string}} colors  lit and unlit dots
   */
  constructor(canvas, colors) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.colors = colors;
    this.pitch = 4;           // CSS pixels from one dot to the next
    this.cols = 96;
    this.lines = [0, 1].map(() => ({text: "", columns: [], offset: 0, hold: 0}));
    this.resize();
    setInterval(() => this.step(), SCROLL_MS);
  }

  /** Fit the dots to the canvas's width (call when the window resizes). */
  resize() {
    const width = this.canvas.clientWidth;
    const dpr = window.devicePixelRatio || 1;
    this.pitch = width < 420 ? 3.4 : 4.2;
    this.cols = Math.floor(width / this.pitch);
    this.canvas.style.height = `${ROWS * this.pitch}px`;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(ROWS * this.pitch * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  /** Show text on line 0 or 1. */
  setLine(n, text) {
    const line = this.lines[n];
    text = toDisplayText(text);
    if (line.text === text) return;
    Object.assign(line, {text, columns: textColumns(text), offset: 0, hold: SCROLL_HOLD});
    this.draw();
  }

  scrolls(line) {
    return line.columns.length > this.cols;
  }

  /** The dot column of a line at display column x. */
  columnAt(line, x) {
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

  draw() {
    const {ctx, pitch, cols} = this;
    const width = this.canvas.clientWidth;
    const x0 = (width - cols * pitch) / 2 + pitch / 2;
    ctx.clearRect(0, 0, width, ROWS * pitch);
    for (let x = 0; x < cols; x++) {
      const bits = this.lines.map(line => this.columnAt(line, x));
      for (let y = 0; y < ROWS; y++) {
        ctx.fillStyle = this.isLit(bits, y) ? this.colors.on : this.colors.off;
        ctx.beginPath();
        ctx.arc(x0 + x * pitch, pitch / 2 + y * pitch, pitch * DOT, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }

  isLit(bits, y) {
    for (let n = 0; n < LINE_TOP.length; n++) {
      const row = y - LINE_TOP[n];
      if (row >= 0 && row < 7) return (bits[n] >> row) & 1;
    }
    return 0;
  }
}

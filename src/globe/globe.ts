// The globe in the page's bottom third: WebGL, drawn as a dot matrix with the
// display's square pixels, pitch and colours, locked to screen pixels.
//
// One fragment shader over the canvas: each dot cell looks at the point of
// the globe under its centre. Land lights it (flat, unshaded), sea
// leaves it unlit, a station city lights it. The station hovered in the list
// (or else the one playing) is turned into view and shown as one red dot
// blinking like a recording light (red, then the city's own dot). A city is
// one whole dot, white (seen on the land, around the
// station playing too); with no station the globe turns slowly. A city
// where others listen (setHeard): its dot blinking red with the REC dot, its place on the
// screen told (onPlaces) for their names beside it. A city
// pointed at or chosen: its station playing, else one another listens to, else its favorite, else its first.
//
// The mouse over it points at a station city (the nearest within POINT_PX):
// that one is shown as hovered (the red dot; the page lights it in the list
// and the info, and plays it while none is chosen), without turning the
// globe to it; the globe stops there, and turns on as it was when the mouse
// leaves the city. A click there chooses it (onChoose).
//
// It can be turned by hand, by touch (on a phone): while held, the station
// city nearest the aim, the middle of the view (not of the globe) (within
// EXPLORE_PX, EXPLORE_CHOSEN_PX if one was chosen when it was touched) is
// explored, the red dot on it as the mouse's (none near: on the aim, the
// aim; the page plays it while none is chosen); held steady (within
// STEADY_PX) for LOCK_MS, it is locked; moved, and the wait starts again.
// Let go when locked, and that station is chosen (onRelease); before
// (played or not), and nothing is (the globe turns back to the station
// playing, as after a swipe: very slowly at first). The land in the middle
// follows the finger 1:1.
//
// A mouse held and moved turns it the same way (a plain click still
// chooses, above: only once it has moved does a mouse's hold turn it, so a
// click is not mistaken for the start of a drag), but only turns it: no
// centred dot explored, no choosing by letting go - on a computer, the
// list or a click on the globe itself is there to choose from.
//
// On a computer, two fingers on the trackpad (wheel events) swipe it round
// as a canvas is moved about: the land follows the fingers (and the
// trackpad's own momentum after them). When the swiping stops it turns on
// from there as before, easing into it: slowly round over EASE_IN_MS, back
// to the station over SWIPE_RETURN_MS (very slowly at first: time to look around);
// a station playing, not turned back to at all until PLAYING_RETURN_DELAY_MS has passed
// (time to look around before the globe starts moving). A pinch (ctrlKey) is left to the browser.
//
// Turning slowly round (SPIN a second), on from wherever a station or a hand
// left it: its angle and its tilt kept, not sprung back.
//
// Land: Natural Earth 110m, 360x180, one bit per degree (land.bin, made by
// tools/make-globe-assets.py).

import {screenGrid} from "../display/matrix";
import {GlobeIcon} from "./favicon";
import {INTRO_END, SHIFT_AT, SHOW, SPIN, START_YAW, drawFlights, cityAt, landings, shifted, turned} from "./intro";

const MAX_STATIONS = 64; // cities (uniform array size): fits phone GPUs too
const LAND_W = 360,
  LAND_H = 180;
const SIZE = 0.47; // radius, of the canvas's smaller side
const PHONE_SIZE = 0.45; // a phone's radius, of the canvas's width (the list's)
const REST_PITCH = 25; // degrees of tilt at the start
const TURN = 0.02; // left of the way to a station after a second
const REC_PERIOD = 2,
  REC_ON = 0.5; // seconds, and the part of it red: the head's (App.css), on the same clock
const DRAG_TURN = 1; // radians a finger turns it per radius dragged: the land in the middle under it, 1:1 (as a swipe)
const INTRO_SIZE = 0.3; // the intro's radius (intro.ts), of the screen's smaller side; as large as in its place at least
const MAX_STEP = 2; // seconds the globe turns on at most in one go
const LOCK_MS = 1000; // held steady this long: locked (let go before: nothing chosen)
const STEADY_PX = 6; // CSS pixels the finger may wander and still be steady
const DRAG_START_PX = 4; // CSS pixels the mouse must move, held, before a click becomes a drag
const MAX_TILT = 80; // degrees, turning by hand
const EASE_IN_MS = 600; // after a swipe: back to full motion in this long
const SWIPE_RETURN_MS = 4000; // after a swipe: back to the station at full speed in this long
const PLAYING_RETURN_DELAY_MS = 3000; // a station playing: wait this long after a swipe before turning back to it at all
const POINT_PX = 8; // CSS pixels: the mouse this near a city points at it
const EXPLORE_PX = 16; // CSS pixels: a city this near the centre, held, is explored
const EXPLORE_CHOSEN_PX = 8; // the same, held when a station is chosen: turned off it sooner

const VERTEX_SHADER = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const FRAGMENT_SHADER = `
precision highp float;
uniform vec2 uCentre;             // globe centre, device pixels from bottom left
uniform float uRadius, uPitch, uSide;   // pitch and side: whole device pixels
uniform vec2 uOffset;             // the grid's first line, device pixels: on the display's
uniform mat3 uRotation;           // view -> world
uniform sampler2D uLand;
uniform vec4 uStations[${MAX_STATIONS}];  // w: 1, or 0 in flight still (intro.ts)
uniform sampler2D uFlights;       // the stations in flight and their beams: how bright, a texel a dot
uniform vec2 uFlightsSize;        // its size, in dots; 0: none
uniform float uFade;              // 0 to 1: the globe coming in
uniform float uHeard[${MAX_STATIONS}];    // 1: others listen there (its dot blinking red), else 0
uniform float uHeardOn;           // 1: the blink's red now
uniform int uCount, uSelected;
uniform vec3 uLed, uLedOff, uRed;
uniform vec3 uRedDot;             // its first cell (bottom left) x, y; its side in cells (1, 2), 0 not shown
uniform vec3 uPlayDot;            // the same: the city playing, blinking, while another is pointed at or explored
const float PI = 3.14159265;

void main() {
  vec2 cell = floor((gl_FragCoord.xy - uOffset) / uPitch);
  vec2 centre = (cell + 0.5) * uPitch + uOffset;
  vec2 p = (centre - uCentre) / uRadius;
  float rr = dot(p, p);
  vec3 color = vec3(0.0);                        // off the globe: black
  vec3 bright = vec3(1.0);
  if (rr <= 1.0) {
    vec3 view = vec3(p, sqrt(1.0 - rr));
    vec3 world = uRotation * view;
    float lat = asin(clamp(world.y, -1.0, 1.0)), lon = atan(world.x, world.z);
    float land = texture2D(uLand, vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI)).r;

    // a city: the one whole dot its point falls in, as the red dot's: white,
    // as lights at night, seen on the land
    vec3 city = vec3(-1.0);
    for (int i = 0; i < ${MAX_STATIONS}; i++) {
      if (i >= uCount) break;
      if (uStations[i].w == 0.0) continue;       // in flight still
      vec3 s = uStations[i].xyz;                 // world -> view: uRotation transposed
      if (i == uSelected) continue;              // the red dot instead
      vec3 v = vec3(dot(uRotation[0], s), dot(uRotation[1], s), dot(uRotation[2], s));
      if (v.z > 0.0 && floor((uCentre + v.xy * uRadius - uOffset) / uPitch) == cell)
        city = uHeard[i] * uHeardOn > 0.5 ? uRed : bright;
    }
    color = land > 0.5 ? uLed : uLedOff;         // flat: no shading to the edge
    if (city.r >= 0.0) color = city;
    color *= uFade;
  }
  if (uFlightsSize.x > 0.0) {
    vec2 light = texture2D(uFlights, (cell + 0.5) / uFlightsSize).ra;
    if (light.y > 0.0) color = uRed * light.y;   // a beam
    color = max(color, mix(uLed * light.x, bright, smoothstep(0.5, 1.0, light.x)));   // a station: white, dimmer: green
  }
  vec2 play = cell - uPlayDot.xy, red = cell - uRedDot.xy;
  if (min(play.x, play.y) >= 0.0 && max(play.x, play.y) < uPlayDot.z)
    color = uRed;
  if (min(red.x, red.y) >= 0.0 && max(red.x, red.y) < uRedDot.z)   // one dot (2x2), blinking like REC
    color = uRed;

  vec2 inCell = floor(gl_FragCoord.xy) - uOffset - cell * uPitch;   // screen pixels into the cell
  inCell.y = uPitch - 1.0 - inCell.y;            // from its top (gl counts up): the gap below, as the display's
  if (max(inCell.x, inCell.y) >= uSide) color = vec3(0.0);   // the gap
  gl_FragColor = vec4(color, 1.0);
}`;

// reduced motion: the red dot lit steady, as the head's (App.css)
export const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

/** The globe's radius (as the canvas's sizes): a phone's (narrow) 90% as wide as it, else as large as fits.
 * GlobeView.css's wide screen counts on it: its canvas as high as this globe. */
export const radiusFor = (width: number, height: number, dpr = 1) =>
  width < 600 * dpr ? width * PHONE_SIZE : Math.min(width, height) * SIZE;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** View -> world, column-major: Ry(yaw) * Rx(-tilt); a city faces us at
 * yaw = its longitude, tilt = its latitude. */
/** The idle globe's angle at a time (ms since 1970): the same on every device. */

export function rotationFor(yaw: number, tilt: number): number[] {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const cx = Math.cos(-tilt),
    sx = Math.sin(-tilt);
  return [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
}

function rgb(hex: string): number[] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export interface GlobeColors {
  on: string;
  off: string;
  selected: string;
}

interface City {
  lat: number;
  lon: number;
  vector: number[];
}

export interface Explored {
  preset: number;
  locked: boolean;
}

type Uniform =
  | "uCentre"
  | "uRadius"
  | "uPitch"
  | "uSide"
  | "uOffset"
  | "uRotation"
  | "uLand"
  | "uStations"
  | "uFlights"
  | "uFlightsSize"
  | "uFade"
  | "uHeard"
  | "uHeardOn"
  | "uCount"
  | "uSelected"
  | "uLed"
  | "uLedOff"
  | "uRed"
  | "uRedDot"
  | "uPlayDot";

export interface Place {
  presets: number[]; // the city's stations
  x: number;
  y: number;
}

export class Globe {
  canvas: HTMLCanvasElement;
  pitch: () => number;
  origin: () => {x: number; y: number};
  stations: City[];
  index: Map<number, number>;
  presets: number[][];
  favorites = new Set<number>(); // the favorites' presets
  heard: number[] = []; // the presets others listen to
  signature: string;
  hovered: number | null;
  active: number | null;
  playing: boolean;
  chosen: boolean;
  explorePx: number;
  yaw: number;
  tilt: number;
  last: number;
  land: Uint8Array | null;
  icon: GlobeIcon;
  radiusCss: number;
  centreY: number;
  aimTilt: number;
  drag: {id: number; x: number; y: number; yaw: number; tilt: number; touch: boolean} | null;
  pending: {id: number; x: number; y: number; yaw: number; tilt: number; touch: boolean} | null;
  swiped: number;
  explored: number;
  steady: {x: number; y: number; since: number} | null;
  told: string;
  onExplore: ((e: Explored | null, held: boolean) => void) | null;
  onChoose: ((preset: number) => void) | null;
  onRelease: ((preset: number) => void) | null;
  pointer: {x: number; y: number} | null;
  pointed: number;
  toldPoint: number | null;
  onPoint: ((preset: number | null) => void) | null;
  /** Each frame: where the cities others listen to are (client CSS px, right
   * of the dot, level with its middle), those on the side seen. */
  onPlaces: ((places: Place[]) => void) | null = null;
  raf = 0; // the next frame asked for
  /** The intro (intro.ts), till the globe is in its place: when the globe first showed, when the stations
   * were in and it began (performance.now(); Infinity: not yet), the turn it began at. */
  intro: {frames: number; shown: number; start: number; yaw: number; place: DOMRect | null; to: DOMRect | null} | null =
    null;
  /** Where the canvas goes after the intro, asked as the globe first shows: it is as large from the start. */
  introPlace: (() => DOMRect) | null = null;
  /** The intro's cities all landed: the page in; where on it the canvas goes (no width: hidden there). */
  onShift: (() => DOMRect) | null = null;
  /** The intro over (or cut short): the canvas to its place. */
  onIntro: (() => void) | null = null;
  // only with WebGL: without it the constructor returns before these
  gl!: WebGLRenderingContext;
  program!: WebGLProgram;
  uniforms!: Record<Uniform, WebGLUniformLocation | null>;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} options
   * @param {{on: string, off: string, selected: string}} options.colors
   * @param {() => number} options.pitch       the display's dot pitch, CSS px
   * @param {() => {x: number, y: number}} options.origin  a corner of the display's
   *   dots (client CSS px): the globe's dots on the same grid
   * @param {string} [options.landUrl]
   */
  constructor(
    canvas: HTMLCanvasElement,
    {
      colors,
      pitch,
      origin,
      landUrl = "land.bin",
    }: {
      colors: GlobeColors;
      pitch: () => number;
      origin: () => {x: number; y: number};
      landUrl?: string;
    },
  ) {
    this.canvas = canvas;
    this.pitch = pitch;
    this.origin = origin;
    this.stations = []; // [{lat, lon, vector}] in radians
    this.index = new Map(); // preset -> index in stations
    this.presets = []; // index in stations -> [presets in that city]
    this.signature = "";
    this.hovered = null;
    this.active = null;
    this.playing = false;
    this.chosen = false;
    this.explorePx = EXPLORE_PX; // for this hold: as chosen when it began
    this.yaw = 0; // Europe and Africa in view at the start
    this.tilt = radians(REST_PITCH);
    this.last = performance.now();
    this.land = null; // Uint8Array, LAND_W x LAND_H, 255 for land
    this.radiusCss = 100; // the globe's radius on the screen, CSS px
    this.centreY = 0; // its centre, device px from the canvas's bottom
    this.aimTilt = 0; // the aim's angle above the globe's centre (below: negative)
    this.drag = null; // {id, x, y, yaw, tilt}: held at the pointer
    this.pending = null; // a mouse held, not yet moved enough to be a drag
    this.swiped = -Infinity; // when last swiped with the trackpad (performance.now()): never yet
    this.explored = -1; // index in stations: nearest the centre while held
    this.steady = null; // {x, y, since}: where and since when held still
    this.told = ""; // what onExplore was told last
    this.onExplore = null; // the station explored (or null), and whether still held
    this.onChoose = null; // a click on a city
    this.onRelease = null; // let go on a station locked
    this.pointer = null; // {x, y}: the mouse over the canvas, CSS px
    this.pointed = -1; // index in stations: the city the mouse points at
    this.toldPoint = null; // what onPoint was told last
    this.onPoint = null; // the station the mouse points at, or null

    // the tab's icon: the same globe, small, also without WebGL
    const icon = (this.icon = new GlobeIcon(this, colors, {
      period: REC_PERIOD,
      on: REC_ON,
    }));
    const land = this.loadLand(landUrl);
    land.then(
      () => {
        if (this.raf >= 0) icon.start();
      }, // not once destroyed
      error => console.error("globe:", error),
    );

    const gl = canvas.getContext("webgl", {antialias: false, alpha: false});
    if (!gl) {
      // no WebGL: no globe on the page
      canvas.hidden = true;
      return;
    }
    this.gl = gl;
    this.program = this.compile();
    this.uniforms = this.locate();
    gl.uniform3fv(this.uniforms.uLed, rgb(colors.on));
    gl.uniform3fv(this.uniforms.uLedOff, rgb(colors.off));
    gl.uniform3fv(this.uniforms.uRed, rgb(colors.selected));
    this.listen();
    land.then(
      () => {
        if (this.raf < 0) return;
        this.uploadLand();
        this.raf = requestAnimationFrame(now => this.frame(now));
      },
      () => {},
    );
  }

  /** In the middle of the canvas, the stations in orbit and then down on it, from the first frame with them. */
  startIntro(place: () => DOMRect, onShift: () => DOMRect, onIntro: () => void) {
    this.introPlace = place;
    this.onShift = onShift;
    this.onIntro = onIntro;
    this.intro = {frames: 0, shown: Infinity, start: Infinity, yaw: 0, place: null, to: null};
    this.yaw = START_YAW;
    this.placeCities();
  }

  /** The intro over: told once. */
  introduced() {
    const tell = this.onIntro;
    this.onIntro = null;
    tell?.();
  }

  /** The land or the stations did not come: the page without the intro. */
  skipIntro() {
    if (!this.intro || this.intro.start < Infinity) return;
    this.intro = null;
    this.placeCities();
    this.introduced();
  }

  /** The screen pressed: straight to the globe's way to its place, from the turn it is at, all stations down. */
  hurryIntro() {
    if (!this.intro || this.intro.to) return; // on its way already
    if (this.intro.start === Infinity) return this.skipIntro();
    this.intro.start = performance.now() - SHIFT_AT * 1000;
    this.intro.yaw = this.yaw - turned(SHIFT_AT);
  }

  /** Stop drawing and the tab's icon (the canvas is gone). */
  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = -1; // a frame already running asks for no more
    this.icon.stop();
  }

  /** Station cities: [{preset, lat, lon}] in degrees. */
  setStations(
    list: {
      preset: number;
      lat: number | null;
      lon: number | null;
      favorite?: boolean;
    }[],
  ) {
    const signature = JSON.stringify(list.map(s => [s.preset, s.lat, s.lon, Boolean(s.favorite)]));
    if (signature === this.signature) return;
    this.signature = signature;
    this.stations = [];
    this.presets = [];
    this.index.clear();
    this.favorites.clear();
    const cities = new Map<string, number>(); // "lat,lon" -> index: one dot per city
    for (const s of list) {
      if (s.lat == null || s.lon == null) continue;
      const key = `${s.lat},${s.lon}`;
      if (!cities.has(key)) {
        if (this.stations.length === MAX_STATIONS) continue;
        const lat = radians(s.lat),
          lon = radians(s.lon);
        cities.set(key, this.stations.length);
        this.presets.push([]);
        this.stations.push({
          lat,
          lon,
          vector: [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)],
        });
      }
      if (cities.has(key)) {
        const at = cities.get(key)!;
        this.index.set(s.preset, at);
        this.presets[at].push(s.preset);
        if (s.favorite) this.favorites.add(s.preset);
      }
    }
    if (!this.gl) return;
    this.placeCities();
    this.gl.uniform1i(this.uniforms.uCount, this.stations.length);
    this.setHeard(this.heard); // the cities anew
  }

  /** The stations others listen to: their cities' dots larger. */
  setHeard(presets: number[]) {
    this.heard = presets;
    if (!this.gl) return;
    const flags = new Float32Array(MAX_STATIONS);
    for (const p of presets) if (this.index.has(p)) flags[this.index.get(p)!] = 1;
    this.gl.uniform1fv(this.uniforms.uHeard, flags);
  }

  /** The station playing (or tuning), or null. */
  setActive(preset: number | null) {
    this.active = preset;
  }

  /** A station chosen (not a preview): held from then, a city must be nearer to be explored. */
  setChosen(chosen: boolean) {
    this.chosen = chosen;
  }

  /** Sound playing: only then does the red dot blink (else it is lit steady). */
  setPlaying(playing: boolean) {
    this.playing = playing;
  }

  /** The station hovered in the list, or null. */
  hover(preset: number | null) {
    this.hovered = preset;
  }

  // --- turning by hand ---------------------------------------------------------------

  listen() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", event => {
      if (this.drag || this.pending) return; // held already (another finger, say)
      canvas.setPointerCapture(event.pointerId);
      const now = performance.now();
      const touch = event.pointerType === "touch";
      const held = {id: event.pointerId, x: event.clientX, y: event.clientY, yaw: this.yaw, tilt: this.tilt, touch};
      // touch turns it at once; a mouse only once it has moved (below): so a
      // click still chooses, above, rather than being mistaken for a drag
      if (touch) this.drag = held;
      else this.pending = held;
      this.steady = {x: event.clientX, y: event.clientY, since: now};
      this.explorePx = this.chosen ? EXPLORE_CHOSEN_PX : EXPLORE_PX;
    });
    canvas.addEventListener("pointermove", event => {
      const pending = this.pending;
      if (pending && event.pointerId === pending.id) {
        if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) <= DRAG_START_PX) return;
        this.drag = pending;
        this.pending = null;
      }
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      // a radius dragged turns it DRAG_TURN radians: any place within reach of the middle
      this.yaw = drag.yaw - ((event.clientX - drag.x) * DRAG_TURN) / this.radiusCss;
      const limit = radians(MAX_TILT);
      this.tilt = Math.max(
        -limit,
        Math.min(limit, drag.tilt + ((event.clientY - drag.y) * DRAG_TURN) / this.radiusCss),
      );
      // moved off where it rested: not steady, the wait starts again from here
      const steady = this.steady!;
      if (Math.hypot(event.clientX - steady.x, event.clientY - steady.y) > STEADY_PX)
        this.steady = {
          x: event.clientX,
          y: event.clientY,
          since: performance.now(),
        };
    });
    const letGo = (chosen: boolean) => (event: PointerEvent) => {
      if (this.pending && event.pointerId === this.pending.id) this.pending = null;
      if (!this.drag || event.pointerId !== this.drag.id) return;
      const preset = chosen ? this.releasedPreset(performance.now()) : null;
      this.drag = null;
      this.swiped = performance.now(); // as after a swipe: back very slowly at first, not sprung back
      this.explored = -1;
      this.steady = null;
      // before onExplore(null): a station playing as explored is chosen, not stopped
      if (preset != null) this.onRelease?.(preset);
      this.tell(null);
    };
    canvas.addEventListener("pointerup", letGo(true));
    canvas.addEventListener("pointercancel", letGo(false));
    canvas.addEventListener("lostpointercapture", letGo(false));
    canvas.addEventListener("contextmenu", event => event.preventDefault()); // a long press

    // the mouse (or a pen) over it points; a finger turns it (above)
    canvas.addEventListener("pointermove", event => {
      if (event.pointerType === "touch") return;
      this.pointer = {x: event.offsetX, y: event.offsetY};
    });
    canvas.addEventListener("pointerleave", () => {
      this.pointer = null;
    });
    canvas.addEventListener("click", () => {
      // a finger points at none: touch chooses above
      if (this.toldPoint != null) this.onChoose?.(this.toldPoint);
    });

    // two fingers on the trackpad (or a mouse's wheel): the land follows them
    canvas.addEventListener(
      "wheel",
      event => {
        if (event.ctrlKey || this.drag) return; // a pinch: the browser's zoom
        event.preventDefault();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.radiusCss : 1;
        const limit = radians(MAX_TILT);
        this.yaw += (event.deltaX * unit) / this.radiusCss;
        this.tilt = Math.max(-limit, Math.min(limit, this.tilt - (event.deltaY * unit) / this.radiusCss));
        this.swiped = performance.now();
      },
      {passive: false},
    );
  }

  /** The station city nearest a point (CSS px in the canvas), within
   * `within` CSS px and on the side turned to us: its index, or -1.
   * m: rotation(); sizes in device px. */
  nearest(
    m: number[],
    width: number,
    height: number,
    radius: number,
    dpr: number,
    at: {x: number; y: number},
    within: number,
  ): number {
    let nearest = -1,
      best = within;
    this.stations.forEach(({vector: v}, i) => {
      const z = m[6] * v[0] + m[7] * v[1] + m[8] * v[2]; // world -> view: m transposed
      if (z <= 0) return;
      const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
      const y = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
      const d = Math.hypot((width / 2 + x * radius) / dpr - at.x, (height - this.centreY - y * radius) / dpr - at.y);
      if (d < best) [nearest, best] = [i, d];
    });
    return nearest;
  }

  /** Sound plays from this city (an index in stations): the red dot blinks there only. */
  playingAt(index: number) {
    return this.playing && this.active != null && this.index.get(this.active) === index;
  }

  /** A city's preset: the one playing if it is there, else one another
   * listens to, else a favorite, else its first. */
  cityPreset(index: number): number | null {
    const presets = this.presets[index] || [];
    if (this.active != null && presets.includes(this.active)) return this.active;
    return presets.find(p => this.heard.includes(p)) ?? presets.find(p => this.favorites.has(p)) ?? presets[0] ?? null;
  }

  /** Tell onPoint, when the station pointed at changes. */
  tellPoint(preset: number | null) {
    if (preset === this.toldPoint) return;
    this.toldPoint = preset;
    this.onPoint?.(preset);
  }

  /** Held steady LOCK_MS on a station. */
  locked(now: number) {
    return this.explored >= 0 && this.steadyFor(now) >= LOCK_MS;
  }

  steadyFor(now: number) {
    return this.steady ? now - this.steady.since : 0;
  }

  /** The explored city's preset: the one playing if it is there, else its first. */
  exploredPreset() {
    return this.cityPreset(this.explored);
  }

  /** Let go now: the station chosen, the one explored if locked; else none. */
  releasedPreset(now: number) {
    return this.locked(now) ? this.exploredPreset() : null;
  }

  /** Tell onExplore, when what it would be told changes. */
  tell(e: Explored | null) {
    const told = JSON.stringify(e);
    if (told === this.told) return;
    this.told = told;
    this.onExplore?.(e, this.drag != null);
  }

  // --- setup ---------------------------------------------------------------------

  compile() {
    const gl = this.gl;
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
    gl.useProgram(program);

    // one quad over the whole canvas
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    return program;
  }

  locate() {
    const names: Uniform[] = [
      "uCentre",
      "uRadius",
      "uPitch",
      "uSide",
      "uOffset",
      "uRotation",
      "uLand",
      "uStations",
      "uFlights",
      "uFlightsSize",
      "uFade",
      "uHeard",
      "uHeardOn",
      "uCount",
      "uSelected",
      "uLed",
      "uLedOff",
      "uRed",
      "uRedDot",
      "uPlayDot",
    ];
    return <Record<Uniform, WebGLUniformLocation | null>>(
      Object.fromEntries(names.map(n => [n, this.gl.getUniformLocation(this.program, n)]))
    );
  }

  async loadLand(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const bits = new Uint8Array(await response.arrayBuffer());
    const pixels = new Uint8Array(LAND_W * LAND_H);
    for (let i = 0; i < pixels.length; i++) pixels[i] = (bits[i >> 3] >> (i & 7)) & 1 ? 255 : 0;
    this.land = pixels;
  }

  uploadLand() {
    const gl = this.gl,
      pixels = this.land;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, LAND_W, LAND_H, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.uniforms.uLand, 0);
    // the intro's stations in flight (drawIntro): of any size, so clamped, not mipmapped
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.uniforms.uFlights, 1);
  }

  // --- each frame ------------------------------------------------------------------

  /** Index of the station to show (the red dot): explored, pointed at,
   * hovered, else active, else -1. */
  selected(): number {
    if (this.drag) return this.explored;
    if (this.pointed >= 0) return this.pointed;
    return this.target();
  }

  /** Index of the station to turn to: hovered (in the list), else active,
   * else -1 (turning slowly round). Not the one pointed at: the globe stops
   * with it under the mouse (advance). */
  target(): number {
    for (const preset of [this.hovered, this.active])
      if (preset != null && this.index.has(preset)) return this.index.get(preset)!;
    return -1;
  }

  /** Turn on to the time now (performance.now()): from the page's frames,
   * and from the icon's timer while the tab is hidden and there are none. */
  advance(now: number) {
    const dt = Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
    this.last = Math.max(this.last, now);
    if (this.intro) {
      if (this.intro.start === Infinity) return; // waiting for the stations: still, or it would end turned too far
      const t = (now - this.intro.start) / 1000;
      this.yaw = this.intro.yaw + turned(t);
      if (t < INTRO_END) return;
      this.intro = null;
      this.placeCities();
      if (this.target() >= 0) this.swiped = now; // to the station playing from still, as after a swipe
    }
    // held: turned by hand only; the mouse on a city: still, the
    // city stays under it
    // after a swipe, from still to full motion (smoothstep): no jolt; back
    // to a station the slower; one playing, not turned back to at all for a while first
    const target = this.target();
    const delay = target >= 0 && this.playingAt(target) ? PLAYING_RETURN_DELAY_MS : 0;
    const k = Math.min(1, Math.max(0, (now - this.swiped - delay) / (target >= 0 ? SWIPE_RETURN_MS : EASE_IN_MS)));
    const motion = k * k * (3 - 2 * k);
    if (!this.drag && this.pointed < 0 && motion > 0) this.turn(dt * motion, target);
  }

  /** Is land at a point (radians)? As the shader looks it up. */
  isLand(lat: number, lon: number): boolean {
    if (!this.land) return false;
    const x = Math.min(LAND_W - 1, Math.floor((lon / (2 * Math.PI) + 0.5) * LAND_W));
    const y = Math.min(LAND_H - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * LAND_H)));
    return this.land[y * LAND_W + x] > 127;
  }

  /** Turn towards the selected station, or slowly round from where it is. */
  turn(dt: number, selected: number) {
    if (selected >= 0) {
      const target = this.stations[selected];
      const ease = 1 - Math.pow(TURN, dt);
      const dYaw = Math.atan2(Math.sin(target.lon - this.yaw), Math.cos(target.lon - this.yaw));
      this.yaw += dYaw * ease; // the short way round
      this.tilt += (target.lat - this.aimTilt - this.tilt) * ease; // the city on the aim, not the globe's centre
    } else {
      this.yaw += dt * SPIN; // about its axis, its tilt as it is
    }
  }

  /** The cities for the shader: on the globe, or in the intro those landed on so far. */
  placeCities(landed: boolean[] = this.stations.map(() => !this.intro)) {
    if (!this.gl) return;
    const flat = new Float32Array(MAX_STATIONS * 4);
    this.stations.forEach((s, i) => flat.set([...s.vector, Number(landed[i])], i * 4));
    this.gl.uniform4fv(this.uniforms.uStations, flat);
  }

  /** The intro at a time: the cities landed on, the stations in flight (a texel a dot, from the grid's
   * first line). */
  drawIntro(now: number, centre: [number, number], radius: number, pitch: number, offset: [number, number]) {
    const {gl, canvas, uniforms: u} = this;
    const {start, yaw} = this.intro!;
    if (start === Infinity) return;
    const t = (now - start) / 1000;
    const lands = landings(this.stations, yaw);
    const m = this.rotation();
    this.placeCities(lands.map(land => t >= land));

    const cols = Math.ceil(canvas.width / pitch) + 1,
      rows = Math.ceil(canvas.height / pitch) + 1;
    const lights = new Uint8Array(cols * rows * 2);
    drawFlights(
      this.stations.map(s => cityAt(s, m)),
      lands,
      t,
      Math.hypot(canvas.width, canvas.height) / 2 / radius,
      (px, py, light, beam) => {
        const col = Math.floor((centre[0] + px * radius - offset[0]) / pitch),
          row = Math.floor((centre[1] + py * radius - offset[1]) / pitch);
        const size = light > 0.9 && !beam ? 2 : 1; // the station itself 2x2, as the red dot
        for (let c = col; c < Math.min(cols, col + size); c++)
          for (let r = row; r < Math.min(rows, row + size); r++)
            if (c >= 0 && r >= 0) {
              const texel = (r * cols + c) * 2 + Number(beam); // two in each: a station's light, a beam's
              lights[texel] = Math.max(lights[texel], light * 255);
            }
      },
    );
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, cols, rows, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, lights);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uFlightsSize, cols, rows);
  }

  /** View -> world: Ry(yaw) * Rx(-tilt), column-major. */
  rotation(): number[] {
    return rotationFor(this.yaw, this.tilt);
  }

  /** A station's lock screen picture (PNG data url), "" before the land. */
  artwork(preset: number): string {
    return this.land ? this.icon.artwork(preset) : "";
  }

  frame(now: number) {
    if (this.raf < 0) return;
    const {gl, canvas, uniforms: u} = this;
    this.advance(now);
    if (this.intro) {
      // from the third frame: the first ones, the shader compiling, may take long: not cut from it
      this.intro.frames++;
      if (this.intro.frames > 2 && this.intro.shown === Infinity) {
        this.intro.shown = now;
        this.intro.place = this.introPlace!();
      }
      if (this.intro.start === Infinity && this.intro.shown < Infinity && this.stations.length) {
        this.intro.start = now;
        this.intro.yaw = this.yaw;
      }
    }
    // before the canvas is measured: over (the intro null), this frame on the canvas in its place already
    if (this.intro && now >= this.intro.start + SHIFT_AT * 1000) this.intro.to ??= this.onShift!();
    if (this.onIntro && (!this.intro || this.intro.to?.width === 0)) this.introduced();
    if (!canvas.clientWidth) {
      // hidden (the info in its place): turn, not draw
      this.pointer = null;
      this.pointed = -1;
      canvas.classList.remove("pointing");
      this.tellPoint(null);
      this.onPlaces?.([]);
      this.raf = requestAnimationFrame(t => this.frame(t));
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    // its size exactly (clientWidth is rounded to CSS px): one canvas pixel a screen pixel
    const size = canvas.getBoundingClientRect();
    const width = Math.round(size.width * dpr),
      height = Math.round(size.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    const m = this.rotation();
    const {pitch, side} = screenGrid(this.pitch(), dpr); // as the display's
    // the grid's lines where the display's are (gl counts from the bottom
    // left): device pixels into the canvas to the first, left and bottom
    const box = size,
      origin = this.origin();
    const mod = (n: number) => ((Math.round(n) % pitch) + pitch) % pitch;
    let ox = mod((origin.x - box.left) * dpr),
      oy = mod(height - (origin.y - box.top) * dpr);
    // as large as fits the canvas; a phone's (narrow): 90% as wide as it (the
    // list), cut off below if too tall; its top at the canvas's either way
    const shown = this.intro ? Math.min(1, Math.max(0, (now - this.intro.shown) / 1000 / SHOW)) : 1;
    let radius = radiusFor(width, height, dpr);
    let centreX = width / 2,
      centreY = height - radius; // gl: from the bottom
    const intro = this.onIntro ? this.intro : null;
    if (intro) {
      // the canvas the whole screen (and on under a phone's bars): the globe in the middle of what is seen of it
      const seen = Math.min(height, (window.visualViewport?.height ?? window.innerHeight) * dpr);
      const inPlace = intro.to ?? intro.place;
      const r = inPlace ? radiusFor(Math.round(inPlace.width * dpr), Math.round(inPlace.height * dpr), dpr) : 0;
      radius = Math.max(Math.min(width, seen) * INTRO_SIZE, r); // it never grows
      centreY = height - seen / 2;
      if (intro.to) {
        // then to where it is drawn on the canvas in its place (above), all of it here: its
        // dots with it, not it over dots that stay, from the grid's into the grid's again
        const k = shifted((now - intro.start) / 1000);
        const w = Math.round(intro.to.width * dpr);
        const glide = (from: number, to: number, line: number) => {
          const apart = from - to - pitch * Math.round((from - to) / pitch); // the grid's lines there, from here
          const phase = line - from + k * apart;
          const first = Math.round(from + k * (to - from) + phase); // a whole pixel
          return [first - phase, mod(first)];
        };
        [centreX, ox] = glide(centreX, Math.round((intro.to.left - size.left) * dpr) + w / 2, ox);
        [centreY, oy] = glide(centreY, height - Math.round((intro.to.top - size.top) * dpr) - r, oy);
        radius += k * (r - radius);
      }
    }
    this.centreY = centreY;
    this.radiusCss = radius / dpr;

    // the city the mouse points at: it moves under it as the globe turns
    this.pointed =
      this.pointer && !this.drag ? this.nearest(m, width, height, radius, dpr, this.pointer, POINT_PX) : -1;
    // held: the city nearest the aim, the middle of the canvas's part on the
    // screen (it runs on under a phone's browser bars), not the globe's
    const screenBottom = (window.visualViewport?.height ?? window.innerHeight) - size.top;
    const aim = {
      x: width / 2 / dpr,
      y: Math.min(height / dpr, screenBottom) / 2,
    };
    this.aimTilt = Math.asin(Math.max(-1, Math.min(1, ((height - centreY) / dpr - aim.y) / this.radiusCss)));
    // a mouse only turns it (above): no centred dot held toward, no choosing by release,
    // on a computer - the list, or a click on the globe itself, is there to choose from
    if (this.drag)
      this.explored = this.drag.touch ? this.nearest(m, width, height, radius, dpr, aim, this.explorePx) : -1;
    canvas.classList.toggle("pointing", this.pointed >= 0); // no cursor over its blinking
    this.tellPoint(this.pointed >= 0 ? this.cityPreset(this.pointed) : null);
    const selected = intro && !intro.to ? -1 : this.selected(); // no city red till all are down

    // the red dot: blinking like REC, red and then the city's own dot, in
    // step with the head's; lit steady while held (a finger choosing a station)
    const t = now / 1000;
    // blinking only on the city playing; else (another pointed at or
    // explored, nothing playing) lit steady
    const blinkOn = REDUCED_MOTION.matches || (t / REC_PERIOD) % 1 < REC_ON;
    const recOn = Boolean(this.drag) || !this.playingAt(selected) || blinkOn;
    if (this.drag) {
      const locked = this.locked(now);
      const preset = this.exploredPreset();
      this.tell(preset == null ? null : {preset, locked});
    }

    gl.uniformMatrix3fv(u.uRotation, false, new Float32Array(m));
    if (this.intro) this.drawIntro(now, [centreX, centreY], radius, pitch, [ox, oy]);
    else gl.uniform2f(u.uFlightsSize, 0, 0);
    gl.uniform1f(u.uFade, shown);
    gl.uniform2f(u.uCentre, centreX, centreY);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform1f(u.uPitch, pitch);
    gl.uniform2f(u.uOffset, ox, oy);
    gl.uniform1f(u.uSide, side);
    // between the red blinks: the city lit as the others
    gl.uniform1i(u.uSelected, !recOn ? -1 : selected);

    // the red dot: the one cell the station falls in (world -> view: m
    // transposed), [x, y, on the side seen]; held with none near, the
    // centre's, the aim
    // a fine globe: 2x2, the point nearest its middle
    const dotCells = 2; // 2x2: one dot is lost among the globe's
    const first = (px: number) => Math.floor(px / pitch - (dotCells - 1) / 2);
    const cellOf = (index: number) => {
      const v = this.stations[index].vector;
      const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
      const y = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
      const z = m[6] * v[0] + m[7] * v[1] + m[8] * v[2];
      return [first(centreX + x * radius - ox), first(centreY + y * radius - oy), z > 0] as const;
    };
    // another city pointed at or explored: the one playing blinks on in its place
    const playingCity =
      !(intro && !intro.to) && this.playing && this.active != null ? (this.index.get(this.active) ?? -1) : -1;
    if (playingCity >= 0 && playingCity !== selected) {
      const [x, y, seen] = cellOf(playingCity);
      gl.uniform3f(u.uPlayDot, x, y, seen && blinkOn ? dotCells : 0);
    } else {
      gl.uniform3f(u.uPlayDot, 0, 0, 0);
    }
    if (selected >= 0) {
      const [x, y, seen] = cellOf(selected);
      gl.uniform3f(u.uRedDot, x, y, seen && recOn ? dotCells : 0);
    } else if (this.drag?.touch) {
      gl.uniform3f(u.uRedDot, first(aim.x * dpr - ox), first(height - aim.y * dpr - oy), dotCells);
    } else {
      gl.uniform3f(u.uRedDot, 0, 0, 0);
    }

    gl.uniform1f(u.uHeardOn, blinkOn ? 1 : 0); // in step with the red dot's and the head's
    if (this.onPlaces) {
      const places: Place[] = [];
      for (const p of new Set(this.heard.map(p => this.index.get(p) ?? -1))) {
        if (p < 0) continue;
        const [x, y, seen] = cellOf(p);
        if (!seen) continue;
        // the red dot's first cell (gl: from the bottom left; hovered, it is the red dot's
        // 2x2) -> the client's, past its right, its middle
        const left = size.left + ((x + dotCells) * pitch + ox) / dpr;
        const top = size.top + (height - ((y + 1) * pitch + oy)) / dpr;
        places.push({presets: this.presets[p], x: left, y: top});
      }
      this.onPlaces(places);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.raf = requestAnimationFrame(t => this.frame(t));
  }
}

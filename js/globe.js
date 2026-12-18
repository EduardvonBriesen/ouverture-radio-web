// The globe behind the page: WebGL, drawn as a dot matrix with the
// display's square pixels, pitch and colours, locked to screen pixels.
//
// One fragment shader over the canvas: each dot cell looks at the point of
// the globe under its centre. Land lights it (shaded towards the edge), sea
// leaves it unlit, a station city lights it. The station hovered in the list
// (or else the one playing) is turned into view and shown as one red dot
// blinking like a recording light. With no station the globe turns slowly.
//
// Land: Natural Earth 110m, 360x180, one bit per degree (land.bin, made by
// tools/make-radio-web-assets.py).

import {screenGrid} from "./matrix.js";
import {GlobeIcon} from "./favicon.js";

const MAX_STATIONS = 64;          // cities (uniform array size): fits phone GPUs too
const LAND_W = 360, LAND_H = 180;
const SIZE = 0.45;                // radius, of the page column's width
const CENTRE_Y = 0.7;             // the centre, down the screen
const REST_PITCH = 25;            // degrees of tilt when no station is shown
const SPIN = 0.12;                // radians a second when no station is shown
const TURN = 0.02;                // left of the way to a station after a second
const REC_PERIOD = 1.2, REC_ON = 0.6;   // seconds, and the part of it lit
const MAX_STEP = 2;               // seconds the globe turns on at most in one go

const VERTEX_SHADER = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const FRAGMENT_SHADER = `
precision highp float;
uniform vec2 uCentre;             // globe centre, device pixels from bottom left
uniform float uRadius, uPitch, uSide, uTime;   // pitch and side: whole device pixels
uniform mat3 uRotation;           // view -> world
uniform sampler2D uLand;
uniform vec3 uStations[${MAX_STATIONS}];
uniform int uCount, uSelected;
uniform vec3 uLed, uLedOff, uRed;
uniform vec3 uRedDot;             // cell x, cell y, shown (1) or not (0)
const float PI = 3.14159265;

void main() {
  vec2 cell = floor(gl_FragCoord.xy / uPitch);
  vec2 centre = (cell + 0.5) * uPitch;
  vec2 p = (centre - uCentre) / uRadius;
  float rr = dot(p, p);
  if (rr > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  vec3 view = vec3(p, sqrt(1.0 - rr));
  vec3 world = uRotation * view;
  float lat = asin(clamp(world.y, -1.0, 1.0)), lon = atan(world.x, world.z);
  float land = texture2D(uLand, vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI)).r;
  float shade = 0.3 + 0.7 * view.z;              // full in the middle, dim at the edge
  vec3 color = land > 0.5 ? uLed * shade : uLedOff;

  float cellAngle = uPitch / uRadius / max(view.z, 0.3);   // a dot's size, as an angle
  for (int i = 0; i < ${MAX_STATIONS}; i++) {
    if (i >= uCount) break;
    if (i == uSelected) continue;                // the red dot instead
    if (acos(clamp(dot(world, uStations[i]), -1.0, 1.0)) < cellAngle * 0.5)
      color = uLed * shade;
  }
  if (uRedDot.z > 0.5 && cell == uRedDot.xy)     // exactly one dot, blinking like REC
    color = fract(uTime / ${REC_PERIOD.toFixed(2)}) < ${REC_ON.toFixed(2)} ? uRed : uRed * 0.18;

  vec2 inCell = floor(gl_FragCoord.xy) - cell * uPitch;   // screen pixels into the cell
  if (max(inCell.x, inCell.y) >= uSide) color = vec3(0.0);   // the gap
  gl_FragColor = vec4(color, 1.0);
}`;

const radians = degrees => degrees * Math.PI / 180;

function rgb(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

export class Globe {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} options
   * @param {{on: string, off: string, selected: string}} options.colors
   * @param {() => number} options.pitch       the display's dot pitch, CSS px
   * @param {() => number} options.columnWidth the page column's width, CSS px
   * @param {string} [options.landUrl]
   */
  constructor(canvas, {colors, pitch, columnWidth, landUrl = "land.bin"}) {
    this.canvas = canvas;
    this.pitch = pitch;
    this.columnWidth = columnWidth;
    this.stations = [];             // [{lat, lon, vector}] in radians
    this.index = new Map();         // preset -> index in stations
    this.signature = "";
    this.hovered = null;
    this.active = null;
    this.yaw = radians(10);
    this.tilt = radians(REST_PITCH);
    this.last = performance.now();
    this.land = null;               // Uint8Array, LAND_W x LAND_H, 255 for land

    // the tab's icon: the same globe, small, also without WebGL
    const icon = new GlobeIcon(this, colors, {period: REC_PERIOD, on: REC_ON});
    const land = this.loadLand(landUrl);
    land.then(() => icon.start(), error => console.error("globe:", error));

    const gl = canvas.getContext("webgl", {antialias: false, alpha: false});
    if (!gl) {                      // no WebGL: no globe on the page
      canvas.hidden = true;
      return;
    }
    this.gl = gl;
    this.program = this.compile();
    this.uniforms = this.locate();
    gl.uniform3fv(this.uniforms.uLed, rgb(colors.on));
    gl.uniform3fv(this.uniforms.uLedOff, rgb(colors.off));
    gl.uniform3fv(this.uniforms.uRed, rgb(colors.selected));
    land.then(() => {
      this.uploadLand();
      requestAnimationFrame(now => this.frame(now));
    }, () => {});
  }

  /** Station cities: [{preset, lat, lon}] in degrees. */
  setStations(list) {
    const signature = JSON.stringify(list.map(s => [s.preset, s.lat, s.lon]));
    if (signature === this.signature) return;
    this.signature = signature;
    this.stations = [];
    this.index.clear();
    const cities = new Map();       // "lat,lon" -> index: one dot per city
    for (const s of list) {
      if (s.lat == null || s.lon == null) continue;
      const key = `${s.lat},${s.lon}`;
      if (!cities.has(key)) {
        if (this.stations.length === MAX_STATIONS) continue;
        const lat = radians(s.lat), lon = radians(s.lon);
        cities.set(key, this.stations.length);
        this.stations.push({lat, lon, vector: [
          Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]});
      }
      if (cities.has(key)) this.index.set(s.preset, cities.get(key));
    }
    if (!this.gl) return;
    const flat = new Float32Array(MAX_STATIONS * 3);
    this.stations.forEach((s, i) => flat.set(s.vector, i * 3));
    this.gl.uniform3fv(this.uniforms.uStations, flat);
    this.gl.uniform1i(this.uniforms.uCount, this.stations.length);
  }

  /** The station playing (or tuning), or null. */
  setActive(preset) { this.active = preset; }

  /** The station hovered in the list, or null. */
  hover(preset) { this.hovered = preset; }

  // --- setup ---------------------------------------------------------------------

  compile() {
    const gl = this.gl;
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program));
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
    const names = ["uCentre", "uRadius", "uPitch", "uSide", "uTime", "uRotation", "uLand",
                   "uStations", "uCount", "uSelected", "uLed", "uLedOff", "uRed", "uRedDot"];
    return Object.fromEntries(names.map(n => [n, this.gl.getUniformLocation(this.program, n)]));
  }

  async loadLand(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const bits = new Uint8Array(await response.arrayBuffer());
    const pixels = new Uint8Array(LAND_W * LAND_H);
    for (let i = 0; i < pixels.length; i++) pixels[i] = (bits[i >> 3] >> (i & 7)) & 1 ? 255 : 0;
    this.land = pixels;
  }

  uploadLand() {
    const gl = this.gl, pixels = this.land;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, LAND_W, LAND_H, 0,
                  gl.LUMINANCE, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.uniforms.uLand, 0);
  }

  // --- each frame ------------------------------------------------------------------

  /** Index of the station to show: hovered, else active, else -1. */
  selected() {
    for (const preset of [this.hovered, this.active])
      if (preset != null && this.index.has(preset)) return this.index.get(preset);
    return -1;
  }

  /** Turn on to the time now (performance.now()): from the page's frames,
   * and from the icon's timer while the tab is hidden and there are none. */
  advance(now) {
    const dt = Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
    this.last = Math.max(this.last, now);
    this.turn(dt, this.selected());
  }

  /** Is land at a point (radians)? As the shader looks it up. */
  isLand(lat, lon) {
    if (!this.land) return false;
    const x = Math.min(LAND_W - 1, Math.floor((lon / (2 * Math.PI) + 0.5) * LAND_W));
    const y = Math.min(LAND_H - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * LAND_H)));
    return this.land[y * LAND_W + x] > 127;
  }

  /** Turn towards the selected station, or slowly round. */
  turn(dt, selected) {
    if (selected >= 0) {
      const target = this.stations[selected];
      const ease = 1 - Math.pow(TURN, dt);
      const dYaw = Math.atan2(Math.sin(target.lon - this.yaw), Math.cos(target.lon - this.yaw));
      this.yaw += dYaw * ease;                     // the short way round
      this.tilt += (target.lat - this.tilt) * ease;
    } else {
      this.yaw += dt * SPIN;
      this.tilt += (radians(REST_PITCH) - this.tilt) * (1 - Math.pow(0.3, dt));
    }
  }

  /** View -> world: Ry(yaw) * Rx(-tilt), column-major. */
  rotation() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cx = Math.cos(-this.tilt), sx = Math.sin(-this.tilt);
    return [cy, 0, -sy,  sy * sx, cx, cy * sx,  sy * cx, -sx, cy * cx];
  }

  frame(now) {
    const {gl, canvas, uniforms: u} = this;
    this.advance(now);

    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * dpr), height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    const selected = this.selected();
    const m = this.rotation();
    const {pitch, side} = screenGrid(this.pitch(), dpr);   // as the display's
    const centreY = height * (1 - CENTRE_Y);       // GL counts y from the bottom
    // as wide as SIZE of the column, but within the screen
    const radius = Math.min(this.columnWidth() * SIZE * dpr, centreY * 0.96, width * 0.47);

    gl.uniformMatrix3fv(u.uRotation, false, new Float32Array(m));
    gl.uniform2f(u.uCentre, width / 2, centreY);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform1f(u.uPitch, pitch);
    gl.uniform1f(u.uSide, side);
    gl.uniform1f(u.uTime, now / 1000);
    gl.uniform1i(u.uSelected, selected);

    // the red dot: the one cell the station falls in (world -> view: m transposed)
    if (selected >= 0) {
      const v = this.stations[selected].vector;
      const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
      const y = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
      const z = m[6] * v[0] + m[7] * v[1] + m[8] * v[2];
      gl.uniform3f(u.uRedDot, Math.floor((width / 2 + x * radius) / pitch),
                   Math.floor((centreY + y * radius) / pitch), z > 0 ? 1 : 0);
    } else {
      gl.uniform3f(u.uRedDot, 0, 0, 0);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(t => this.frame(t));
  }
}

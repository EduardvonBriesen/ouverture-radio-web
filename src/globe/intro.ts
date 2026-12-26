// The intro's choreography (globe.ts draws it, GlobeView.tsx moves the globe
// to its place after): the stations fly in from off the screen into orbit round the globe, each diving to
// its city as that is in view, the globe knocked and rippling where they
// hit; then to its place, the page in, the last ripples still running. All
// of it from the time alone: the same at any frame rate, a frame missed or not.

type Vector = [number, number, number];
interface City {
  lon: number;
  vector: Vector | number[];
}

// seconds from the start
export const SHOW = 0.5; // the globe fades in, growing a little
const LAND_FROM = 1.5,
  LAND_TO = 4; // the first city hit, the last
export const SHIFT_AT = LAND_TO + 0.1; // the last hit seen, then to its place
export const INTRO_END = 5; // in its place, the ripples over
const TURNED = INTRO_END; // the globe's turn, on from and into its slow one: never still
export const RIPPLE = 0.9; // a ripple's life

export const SPIN = 0.12; // radians a second the globe turns when no station is shown
const TURN = (236 * Math.PI) / 180; // round by this and its slow turn: every city in view when hit
/** Where the turn starts: it ends with Europe and Africa in view, most of the stations there. */
export const START_YAW = (25 * Math.PI) / 180 - TURN - SPIN * INTRO_END;

const IN_VIEW = 1.1; // radians from the front: come round this far, a city may be hit

const ORBIT_MAX = 1.58; // radii, the highest
const ORBIT_SPEED = 1.6,
  ORBIT_SPREAD = 1.6; // radians a second, the slowest; and how much faster the fastest: all round the globe, not in a swarm
const ARRIVE = 1.1; // seconds from off the screen into orbit, slowing
const ARRIVE_SPREAD = 0.7; // seconds the last sets off after the first: those to hit first, first
const DIVE = 0.7; // seconds from the orbit down
const TRAIL = 0.24; // seconds of its way behind a station
const TRAIL_STEPS = 26,
  ARRIVE_STEPS = 90; // flying in, far faster: closer steps, no gaps
const KNOCK = 0.016; // radii the globe is knocked by one hit, at most
const KNOCK_FADE = 0.07; // seconds
const KNOCK_SWING = 26; // radians a second

/** How far the globe has turned (radians) at a time: slow, fast, slow again. */
export function turned(t: number): number {
  const k = Math.min(1, Math.max(0, t / TURNED));
  return SPIN * t + TURN * k * k * (3 - 2 * k);
}

/** How far the globe is from the middle of the screen (0) to its place (1) at a time: no jolt at either end. */
export function shifted(t: number): number {
  const k = Math.min(1, Math.max(0, (t - SHIFT_AT) / (INTRO_END - SHIFT_AT)));
  return k * k * k * (k * (6 * k - 15) + 10);
}

/** When each city is hit: evenly one after the other, eastward from the west of what is in view
 * at the first; later if not come round far enough yet. */
export function landings(cities: City[], yaw: number): number[] {
  const west = yaw + turned(LAND_FROM) - Math.PI / 2;
  const ahead = (c: City) => (((c.lon - west) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const order = cities.map((_, i) => i).sort((a, b) => ahead(cities[a]) - ahead(cities[b]));
  const lands: number[] = [];
  const last = Math.max(1, cities.length - 1);
  order.forEach((city, n) => {
    let t = LAND_FROM + ((LAND_TO - LAND_FROM) * n) / last;
    const enough = ahead(cities[city]) - Math.PI / 2 - IN_VIEW + turned(LAND_FROM);
    while (t < LAND_TO && turned(t) < enough) t += 0.005;
    lands[city] = Math.min(t, LAND_TO);
  });
  return lands;
}

/** A city as seen (x right, y up, z to the eye; the globe's radius 1) when it is hit: m, the globe's rotation then. */
export function hitPoint(city: City, m: number[]): Vector {
  const [x, y, z] = city.vector;
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}

/** A station's place (as hitPoint's) `before` seconds before it hits: on an
 * orbit of its own over the point, then down, faster and faster. */
export function flight(n: number, hit: Vector, before: number): Vector {
  const own = (n * 0.618034) % 1; // spread evenly, whatever the number of them
  const lean = (own - 0.5) * 1.8;
  const height = 0.22 + (ORBIT_MAX - 1.22) * ((n * 0.414214) % 1);
  const angle = before * (ORBIT_SPEED + ORBIT_SPREAD * ((n * 0.754878) % 1));
  const fallen = Math.max(0, 1 - before / DIVE);
  const r = 1 + height * (1 - fallen ** 3);
  // round the axis nearest its lean, square to the point
  const [x, y, z] = hit;
  const along = Math.sin(lean) * x + Math.cos(lean) * y;
  let axis = [Math.sin(lean) - along * x, Math.cos(lean) - along * y, -along * z];
  const length = Math.hypot(...axis) || 1;
  axis = axis.map(a => a / length);
  const cos = Math.cos(angle) * r,
    sin = Math.sin(angle) * r; // the way the land moves, ahead of it
  return [
    x * cos + (axis[1] * z - axis[2] * y) * sin,
    y * cos + (axis[2] * x - axis[0] * z) * sin,
    z * cos + (axis[0] * y - axis[1] * x) * sin,
  ];
}

/** How far off its orbit a station still is (radii, x and y), flying in from a side of its own;
 * far: the screen's corner from the globe's middle. */
export function arriving(n: number, land: number, t: number, far: number): [number, number] {
  const from = ((land - LAND_FROM) / (LAND_TO - LAND_FROM)) * ARRIVE_SPREAD;
  const left = 1 - Math.min(1, Math.max(0, (t - from) / ARRIVE));
  const off = (far + ORBIT_MAX) * left ** 3;
  const side = n * 2.399963; // the golden angle: from all round, evenly
  return [Math.cos(side) * off, Math.sin(side) * off];
}

/** The stations in flight and their trails at a time: each point seen (radii from the globe's middle), 0 to 1 bright. */
export function drawFlights(
  hits: Vector[],
  lands: number[],
  t: number,
  far: number,
  dot: (x: number, y: number, light: number) => void,
) {
  hits.forEach((hit, n) => {
    const steps = t < ARRIVE + ARRIVE_SPREAD + TRAIL ? ARRIVE_STEPS : TRAIL_STEPS;
    for (let step = steps; step >= 0; step--) {
      const then = t - (step / steps) * TRAIL;
      if (then < 0 || then > lands[n]) continue; // not begun, or down already: the trail runs in after it
      const [ox, oy, z] = flight(n, hit, lands[n] - then);
      const [dx, dy] = arriving(n, lands[n], then, far);
      const x = ox + dx,
        y = oy + dy;
      if (z < 0 && x * x + y * y < 1) continue; // behind the globe
      const light = (1 - step / (steps + 1)) ** 2;
      dot(x, y, z < 0 ? light * 0.5 : light); // farther: dimmer
    }
  });
}

/** Where the hits so far have knocked the globe (radii): away from each, swinging back. */
export function knocked(hits: Vector[], lands: number[], t: number): [number, number] {
  let x = 0,
    y = 0;
  hits.forEach((hit, n) => {
    const age = t - lands[n];
    if (age <= 0) return;
    const push = KNOCK * Math.exp(-age / KNOCK_FADE) * Math.sin(age * KNOCK_SWING);
    x -= hit[0] * push;
    y -= hit[1] * push;
  });
  return [x, y];
}

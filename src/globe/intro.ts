// The intro's choreography (globe.ts draws it, GlobeView.tsx moves the globe
// to its place after): the stations fly in from off the screen into orbit round the globe, slow over
// their cities and come down on a beam to each; then the globe to its place, the page in. All
// of it from the time alone: the same at any frame rate, a frame missed or not.

type Vector = [number, number, number];
interface City {
  lon: number;
  vector: Vector | number[];
}

// seconds from the start
export const SHOW = 0.5; // the globe fades in, growing a little
const LAND_FROM = 1.7,
  LAND_TO = 4; // the first station down, the last
export const SHIFT_AT = LAND_TO + 0.1; // the last one down seen, then to its place
export const INTRO_END = 5; // the globe in its place
const TURNED = INTRO_END; // the globe's turn, on from and into its slow one: never still

export const SPIN = 0.12; // radians a second the globe turns when no station is shown
const TURN = (236 * Math.PI) / 180; // round by this and its slow turn: every city in view when its station lands
/** Where the turn starts: it ends with Europe and Africa in view, most of the stations there. */
export const START_YAW = (25 * Math.PI) / 180 - TURN - SPIN * INTRO_END;

const IN_VIEW = 0.7; // radians from the front: come round this far, a station may be down on its city

const ORBIT_MAX = 1.58; // radii, the highest
const ORBIT_SPEED = 1.6,
  ORBIT_SPREAD = 1.6; // radians a second, the slowest; and how much faster the fastest: all round the globe, not in a swarm
const ARRIVE = 0.9; // seconds from off the screen into orbit, slowing
const ARRIVE_SPREAD = 0.7; // seconds the last sets off after the first: those down first, first
const DESCENT = 1; // seconds over its city, still, before it is down
const BEAM = 0.35; // seconds of them its beam takes to the ground, before it comes down on it
const BEAM_DOTS = 0.045; // radii between the beam's dots
const BRAKE = 0.6; // seconds or so it slows in, out of its orbit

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

/** When each station is down: evenly one after the other, eastward from the west of what is in view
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

/** A city as seen (x right, y up, z to the eye; the globe's radius 1): m, the globe's rotation. */
export function cityAt(city: City, m: number[]): Vector {
  const [x, y, z] = city.vector;
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}

/** A station's place (as cityAt's) `before` seconds before it is down: on an orbit of its
 * own, slowing to stay over its city, as that turns, then straight down on it, softly. */
export function flight(n: number, city: Vector, before: number): Vector {
  const own = (n * 0.618034) % 1; // spread evenly, whatever the number of them
  const lean = (own - 0.5) * 1.8;
  const height = 0.22 + (ORBIT_MAX - 1.22) * ((n * 0.414214) % 1);
  const orbiting = Math.max(0, before - DESCENT);
  const angle = (orbiting ** 2 / (orbiting + BRAKE)) * (ORBIT_SPEED + ORBIT_SPREAD * ((n * 0.754878) % 1));
  const fallen = Math.max(0, 1 - before / (DESCENT - BEAM));
  const r = 1 + height * (1 - fallen * fallen * (3 - 2 * fallen));
  // round the axis nearest its lean, square to the point
  const [x, y, z] = city;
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

/** The stations in flight at a time, and the beams they come down on: each point seen (radii from the
 * globe's middle), 0 to 1 bright. The cities where they are seen then. */
export function drawFlights(
  cities: Vector[],
  lands: number[],
  t: number,
  far: number,
  dot: (x: number, y: number, light: number, beam: boolean) => void,
) {
  cities.forEach((city, n) => {
    const before = lands[n] - t;
    if (before < 0) return; // down already
    const [x, y, z] = flight(n, city, before);
    const [dx, dy] = arriving(n, lands[n], t, far);
    const seen = (px: number, py: number, beam: boolean) => {
      if (z >= 0 || px * px + py * py >= 1) dot(px, py, z < 0 ? 0.5 : 1, beam); // not behind the globe; farther: dimmer
    };
    seen(x + dx, y + dy, false);
    // over its city: the beam from it to the ground, then shorter as it comes down
    const reach = (DESCENT - before) / BEAM;
    if (reach <= 0) return;
    const height = Math.hypot(x, y, z);
    for (let r = 1; r < height; r += BEAM_DOTS)
      if (height - r <= reach * (height - 1)) seen(city[0] * r, city[1] * r, true);
  });
}

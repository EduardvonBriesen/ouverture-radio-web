// A short tick when the mouse comes onto an
// element that lights under it (a key, a station, a link, a text field) and
// on a station city on the globe (main.js calls blip); the same a little lower
// when such an element is clicked (or pressed with Enter or Space) and a city
// chosen on the globe (main.js calls click). Made with Web Audio: no file.
// A browser lets a page sound only after a click or a key on it, so the
// sounds start after the first one. The SOUND key in the head turns them
// off and on (lit when on), kept in the browser (localStorage).

// each a soft wave falling in pitch, faded in and out (no click at either
// end): the hover a light tick, the click the same a little lower and longer
interface Tone { wave: OscillatorType; from: number; to: number; length: number; volume: number }
const HOVER: Tone = {wave: "triangle", from: 1500, to: 1100, length: 0.03, volume: 0.03};  // Hz, s
const CLICK: Tone = {wave: "triangle", from: 1100, to: 700, length: 0.045, volume: 0.04};
const ATTACK_S = 0.003;
const HOVERED = "button, a[href], input";

const STORE_KEY = "radio-web-sound";

let audio: AudioContext | null = null;   // the AudioContext, made on the first click or key
let enabled = localStorage.getItem(STORE_KEY) !== "off";

/** A sound, unless the page may not sound yet. */
function beep({wave, from, to, length, volume}: Tone) {
  if (!enabled || !audio || audio.state !== "running") return;
  const now = audio.currentTime;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = wave;
  tone.frequency.setValueAtTime(from, now);
  tone.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + ATTACK_S);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + length);
}

export const blip = () => beep(HOVER);
export const click = () => beep(CLICK);

/** The sounds, and the key that turns them off and on. */
export function installHoverSound(key: HTMLElement) {
  const show = () => key.setAttribute("aria-pressed", String(enabled));
  show();
  // before the document's click below: turned on, the key's own click sounds
  key.addEventListener("click", () => {
    enabled = !enabled;
    localStorage.setItem(STORE_KEY, enabled ? "on" : "off");
    show();
  });

  const unlock = () => {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume();
  };
  for (const type of ["pointerdown", "keydown"])
    document.addEventListener(type, unlock, {capture: true});

  // once for each element the mouse comes onto (not for its children, not
  // for a finger: a tap sends a mouseover too)
  let current: HTMLElement | null = null;
  document.addEventListener("pointerover", event => {
    if (event.pointerType !== "mouse") return;
    const element = (event.target as Element).closest<HTMLElement>(HOVERED);
    if (element && element !== current && !(element as HTMLButtonElement).disabled) blip();
    current = element;
  });

  // after unlock (pointerdown), so the first click sounds too
  document.addEventListener("click", event => {
    const element = (event.target as Element).closest<HTMLElement>(HOVERED);
    if (element && !(element as HTMLButtonElement).disabled) click();
  });
}

// A short tick when the mouse comes onto an
// element that lights under it (a key, a station, a link, a text field) and
// on a station city on the globe (App.tsx calls blip); the same a little lower
// when such an element is clicked (or pressed with Enter or Space) and a city
// chosen on the globe (App.tsx calls click). Made with Web Audio: no file.
// A browser lets a page sound only after a click or a key on it, so the
// sounds start after the first one.

import {useRef} from "preact/hooks";
import {useEvent} from "./events";

const HOVERED = "button, a[href], input"; // what lights under the mouse

// each a soft wave falling in pitch, faded in and out (no click at either
// end): the hover a light tick, the click the same a little lower and longer
interface Tone {
  wave: OscillatorType;
  from: number;
  to: number;
  length: number;
  volume: number;
}
const HOVER: Tone = {wave: "triangle", from: 1500, to: 1100, length: 0.03, volume: 0.03}; // Hz, s
const CLICK: Tone = {wave: "triangle", from: 1100, to: 700, length: 0.045, volume: 0.04};
const ATTACK_S = 0.003;

let audio: AudioContext | null = null; // the AudioContext, made on the first click or key

/** Whether the browser lets the page sound before a click or key (its
 * autoplay policy: a site played often, a setting): Firefox says so
 * (getAutoplayPolicy); elsewhere an AudioContext starts running only if it
 * may (kept for the ticks; suspended, the first click resumes it). */
function autoplayAllowed() {
  if (navigator.userActivation?.hasBeenActive) return true;
  const nav = navigator as Navigator & {getAutoplayPolicy?: (type: "mediaelement") => string};
  if (nav.getAutoplayPolicy) return nav.getAutoplayPolicy("mediaelement") === "allowed";
  try {
    audio = new AudioContext();
  } catch {
    return false; // no Web Audio: no telling
  }
  return audio.state === "running";
}
const AUTOPLAY = typeof window !== "undefined" && autoplayAllowed();

/** The page may sound now: the browser allows it from the start, or a click
 * or key came (where the browser cannot tell, as if it may). */
export const maySound = () => AUTOPLAY || navigator.userActivation?.hasBeenActive !== false;

/** A sound, unless the page may not sound yet. */
function beep({wave, from, to, length, volume}: Tone) {
  if (!audio || audio.state !== "running") return;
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

let haptics: HTMLLabelElement | null = null; // iOS: a switch, toggled for its tick
let held = false; // a tick asked for outside a touch's event: on the next one

/** A tick felt (a finger on the globe): vibrate where the browser can
 * (Android); iOS (18 on) has no vibrate, but ticks when a switch is
 * toggled, from a touch's own event only: asked for outside one (the
 * globe's frames: a city reached, locked), on the finger's next (it moves
 * a little even held still; let go). */
export function haptic(ms = 10) {
  if ("vibrate" in navigator) {
    navigator.vibrate(ms);
    return;
  }
  if (!haptics) {
    haptics = document.createElement("label");
    haptics.className = "visually-hidden";
    haptics.ariaHidden = "true";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.tabIndex = -1;
    toggle.setAttribute("switch", "");
    haptics.append(toggle);
    haptics.addEventListener("click", event => event.stopPropagation()); // not a key's click (its sound)
    document.body.append(haptics);
    for (const type of ["touchmove", "touchend"])
      document.addEventListener(
        type,
        () => {
          if (held) haptics!.click();
          held = false;
        },
        {capture: true, passive: true},
      );
  }
  if (window.event) haptics.click();
  else held = true;
}

/** Let the page sound: on the first click or key (browsers allow it only after one). */
export function unlock() {
  audio ??= new AudioContext();
  if (audio.state !== "running") void audio.resume();
}

/** The ticks: once for each element that lights under the mouse as it comes
 * onto it (not for its children, not for a finger: a tap sends a pointerover
 * too), and lower when one is clicked (or pressed with Enter or Space). The
 * page may sound from the first click or key on (unlocked first: capture, so
 * the first click sounds too). */
export function useHoverSound() {
  const current = useRef<Element | null>(null);
  const lit = (event: Event) => {
    const element = (event.target as Element).closest(HOVERED);
    return element && !(element as HTMLButtonElement).disabled ? element : null;
  };
  useEvent(document, "pointerdown", unlock, true);
  useEvent(document, "keydown", unlock, true);
  useEvent<PointerEvent>(document, "pointerover", event => {
    if (event.pointerType !== "mouse") return;
    const element = lit(event);
    if (element && element !== current.current) blip();
    current.current = (event.target as Element).closest(HOVERED);
  });
  useEvent(document, "click", event => {
    if (lit(event)) click();
  });
}

// A key's feedback when it is pressed (clicked, or Enter or Space on it):
// solid a moment, as the Ouverture's keys (button.pressed, styles/global.css).

import {useEffect, useRef, useState} from "preact/hooks";

const PRESS_MS = 120;

/** [pressed, press]: press() from the key's click; pressed, PRESS_MS after. */
export function usePress(): [boolean, () => void] {
  const [pressed, setPressed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const press = () => {
    setPressed(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPressed(false), PRESS_MS);
  };
  return [pressed, press];
}

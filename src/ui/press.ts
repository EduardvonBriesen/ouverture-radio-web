// A key's feedback when it is pressed (clicked, or Enter or Space on it):
// solid a moment, as the Ouverture's keys (button.pressed, style.css).

import type {Attachment} from "svelte/attachments";

const PRESS_MS = 120;

export const pressable: Attachment<HTMLElement> = node => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const press = () => {
    node.classList.add("pressed");
    clearTimeout(timer);
    timer = setTimeout(() => node.classList.remove("pressed"), PRESS_MS);
  };
  node.addEventListener("click", press);
  return () => {
    node.removeEventListener("click", press);
    clearTimeout(timer);
  };
};

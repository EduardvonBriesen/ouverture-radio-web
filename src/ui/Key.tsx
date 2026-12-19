// A key: a button of the page's font, solid a moment when pressed, and
// what it does (its word, else its label, else its text) on the display
// while it is hovered or focused. Any button attribute passes through.

import type {ButtonHTMLAttributes} from "preact";
import {useEffect, useState} from "preact/hooks";
import {hint} from "./hint";
import {usePress} from "./press";

export type KeyProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "class"> & {
  /** what the key shows */
  text: string;
  /** what it does, in a word, on the display (default: its label, else its text) */
  word?: string;
  class?: string;
};

export function Key({
  text,
  word,
  class: className,
  onClick,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  ...rest
}: KeyProps) {
  const [pressed, press] = usePress();
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const told = (word ?? (rest["aria-label"] as string | undefined) ?? text).toUpperCase();

  useEffect(() => {
    if (!pointed && !focused) return;
    hint.word = told;
    return () => {
      if (hint.word === told) hint.word = "";
    };
  }, [pointed, focused, told]);

  return (
    <button
      type="button"
      {...rest}
      class={[className, pressed && "pressed"].filter(Boolean).join(" ") || undefined}
      onClick={e => {
        press();
        onClick?.(e);
      }}
      onPointerEnter={e => {
        setPointed(true);
        onPointerEnter?.(e);
      }}
      onPointerLeave={e => {
        setPointed(false);
        onPointerLeave?.(e);
      }}
      onFocus={e => {
        setFocused(e.currentTarget.matches(":focus-visible")); // a click focuses it too: no word kept after
        onFocus?.(e);
      }}
      onBlur={e => {
        setFocused(false);
        onBlur?.(e);
      }}
    >
      {text}
    </button>
  );
}

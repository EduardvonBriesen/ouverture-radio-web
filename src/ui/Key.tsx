// A key: a button of the page's font, solid a moment when pressed, and its
// text on the display while it is hovered or focused (a shorthand's, such as
// EU or *, spelled out). Any button attribute passes through.

import type {ButtonHTMLAttributes} from "preact";
import {useEffect, useState} from "preact/hooks";
import {hint} from "./hint";
import {usePress} from "./press";

export type KeyProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "class"> & {
  /** what the key shows */
  text: string;
  /** a shorthand text spelled out, on the display in its place (EU: Europe) */
  spelledOut?: string;
  class?: string;
};

export function Key({
  text,
  spelledOut,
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
  const told = (spelledOut ?? text).toUpperCase();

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

// The dot-matrix display (matrix.ts): two lines and a word in the top
// right corner, on a canvas kept on whole screen pixels; its text again
// for screen readers. Its ref: resize(), and grid(), where its dots are,
// for the globe's.

import type {Ref} from "preact";
import {useEffect, useImperativeHandle, useRef, useState} from "preact/hooks";
import {onPixels} from "../ui/layout";
import {DotMatrix} from "./matrix";

export type Grid = {pitch: number; x: number; y: number};
export type DisplayHandle = {
  /** Fit the dots to the canvas's width again (the window resized). */
  resize(): void;
  /** The dots' pitch (CSS px) and where the first starts (client CSS px). */
  grid(): Grid | null;
};

export function DotMatrixDisplay({line1, line2, corner = "", ref}: {
  line1: string;
  line2: string;
  corner?: string;
  ref?: Ref<DisplayHandle>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [matrix, setMatrix] = useState<DotMatrix | null>(null);

  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const m = new DotMatrix(canvas.current!, {on: color("--lcd"), off: color("--lcd-off")});
    setMatrix(m);
    return () => m.destroy();
  }, []);
  useEffect(() => onPixels(canvas.current!), []);

  useEffect(() => {
    matrix?.setLine(0, line1);
    matrix?.setLine(1, line2);
  }, [matrix, line1, line2]);
  useEffect(() => { matrix?.setCorner(corner); }, [matrix, corner]);

  useImperativeHandle(ref, () => ({
    resize: () => matrix?.resize(),
    grid() {
      if (!matrix || !canvas.current) return null;
      const box = canvas.current.getBoundingClientRect();
      return {pitch: matrix.pitch, x: box.left + matrix.left(), y: box.top};
    },
  }), [matrix]);

  return (
    <>
      <canvas id="display" class="display" aria-hidden="true" ref={canvas} />
      <p id="display-text" class="visually-hidden" aria-live="polite">{line1 || line2 ? `${line1}. ${line2}` : ""}</p>
    </>
  );
}

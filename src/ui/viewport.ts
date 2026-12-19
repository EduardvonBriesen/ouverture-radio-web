// The page fitted to the screen (layout.ts): as high as what is visible,
// the text's dot on whole screen pixels, never scrolled (a phone's page runs
// on below the screen); onResize after, for what else is measured.

import {useEffect, useRef} from "preact/hooks";
import {useEvent} from "./events";
import {fitHeight, fitText, typing} from "./layout";

export function useViewport(onResize?: () => void) {
  // the keyboard gone, the phone turned: the page as high as the screen
  // again (when the browser sends no resize after it)
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fitLater = () => {
    clearTimeout(later.current);
    later.current = setTimeout(fitHeight, 300);
  };

  useEffect(() => {
    // the page at its top, always: not where it was left on a reload
    history.scrollRestoration = "manual";
    fitHeight();
    fitText();
    window.visualViewport?.addEventListener("resize", fitHeight);
    return () => {
      window.visualViewport?.removeEventListener("resize", fitHeight);
      clearTimeout(later.current);
    };
  }, []);

  useEvent(window, "resize", () => {
    fitHeight();
    fitText();
    onResize?.();
  });
  useEvent(window, "orientationchange", fitLater);
  useEvent(window, "scroll", () => {
    if (!typing() && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
  });
  useEvent(document, "focusout", fitLater);
}

// The window's and the document's events, for a component's life.

import {useEffect, useRef} from "preact/hooks";

/** Listen to `type` on `target` while mounted; the handler as it is when
 * the event comes (its latest props and state). */
export function useEvent<E extends Event = Event>(target: Window | Document, type: string, handler: (event: E) => void,
                                                  capture = false) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const listener = (event: Event) => latest.current(event as E);
    target.addEventListener(type, listener, capture);
    return () => target.removeEventListener(type, listener, capture);
  }, [target, type, capture]);
}

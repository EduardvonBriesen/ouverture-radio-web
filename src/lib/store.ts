// The page's state, shared: an object whose fields are signals. A component
// that reads a field renders again when it is set; set it as a plain field.
// A field's object changed inside is no change: set a new one.

import {signal} from "@preact/signals";

export function store<T extends object>(initial: T): T {
  const fields = {} as T;
  for (const key of Object.keys(initial) as (keyof T)[]) {
    const value = signal(initial[key]);
    Object.defineProperty(fields, key, {
      get: () => value.value,
      set: next => {
        value.value = next;
      },
      enumerable: true,
    });
  }
  return fields;
}

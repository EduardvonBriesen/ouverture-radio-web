// A row of tabs (ARIA tabs pattern): one tab stop, the selected tab; the
// arrows, Home and End move between them; Enter or Space (a click) selects,
// not focus alone, as selecting changes the address. Each tab's id is
// `${prefix}-${tab.id}`, for its panel's aria-labelledby.

import type {TargetedKeyboardEvent} from "preact";
import {Key} from "./Key";

export function Tabs({
  tabs,
  selected,
  onSelect,
  prefix,
  class: className,
  "aria-label": label,
}: {
  tabs: {id: string; text: string}[];
  selected: string;
  onSelect: (id: string) => void;
  prefix: string;
  class?: string;
  "aria-label": string;
}) {
  function keydown(event: TargetedKeyboardEvent<HTMLDivElement>) {
    const keys = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = keys.indexOf(document.activeElement as HTMLElement);
    const to = ({ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: keys.length - 1} as Record<string, number>)[
      event.key
    ];
    if (to === undefined || at < 0) return;
    event.preventDefault();
    keys[(to + keys.length) % keys.length].focus();
  }

  return (
    <div role="tablist" class={className} aria-label={label} onKeyDown={keydown}>
      {tabs.map(tab => (
        <Key
          key={tab.id}
          role="tab"
          id={`${prefix}-${tab.id}`}
          text={tab.text}
          aria-selected={tab.id === selected}
          tabindex={tab.id === selected ? 0 : -1}
          onClick={() => onSelect(tab.id)}
        />
      ))}
    </div>
  );
}

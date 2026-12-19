// The list's filters: all, then the continents with stations (when there
// are two or more), pressed again for all; ? for a random station of those
// shown; * for the favorites only. Spread as the keys above. A key's name
// starts with the text it shows: EU: Europe.

import "./Filters.css";
import {continentsPresent, page, playRandom, setFilters} from "../radio/radio";
import {Key} from "../ui/Key";
import {justify} from "../ui/layout";

export function Filters() {
  const keys = continentsPresent();
  return (
    <nav class="key-row continents" aria-label="Filters" ref={justify}>
      {keys.length >= 2 && (
        <>
          <Key
            text="ALL"
            aria-label="All continents"
            aria-pressed={page.continent === ""}
            onClick={() => setFilters({continent: ""})}
          />
          {keys.map(([name, label]) => (
            // on the display: North America, N.America
            <Key
              key={name}
              text={label}
              spelledOut={name.replace(/^(\w)\w* /, "$1.")}
              aria-label={`${label}: ${name}`}
              aria-pressed={page.continent === name}
              onClick={() => setFilters({continent: name === page.continent ? "" : name})}
            />
          ))}
        </>
      )}
      <Key text="?" spelledOut="Random" aria-label="Random" onClick={playRandom} />
      <Key
        text="*"
        spelledOut="Favorites"
        aria-label="Favorites"
        aria-pressed={page.favoritesOnly}
        onClick={() => setFilters({favoritesOnly: !page.favoritesOnly})}
      />
    </nav>
  );
}

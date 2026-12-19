<!-- The list's filters: all, then the continents with stations (when there
     are two or more), pressed again for all; ? for a random station of those
     shown; * for the favorites only. Spread as the keys above. -->
<script lang="ts">
  import Key from "../ui/Key.svelte";
  import {justify} from "../ui/layout";
  import {continentsPresent, page, playRandom, setFilters} from "../radio/radio.svelte";

  const keys = $derived(continentsPresent());
</script>

<!-- a key's name starts with the text it shows: EU: Europe -->
<nav id="continents" class="continents" aria-label="Filters" {@attach justify}>
  {#if keys.length >= 2}
    <Key text="ALL" word="All" aria-label="All continents" aria-pressed={page.continent === ""}
         onclick={() => setFilters({continent: ""})} />
    {#each keys as [name, label] (name)}
      <!-- on the display: North America, N.America -->
      <Key text={label} word={name.replace(/^(\w)\w* /, "$1.")} aria-label="{label}: {name}" aria-pressed={page.continent === name}
           onclick={() => setFilters({continent: name === page.continent ? "" : name})} />
    {/each}
  {/if}
  <Key text="?" aria-label="Random" onclick={playRandom} />
  <Key text="*" aria-label="Favorites" aria-pressed={page.favoritesOnly}
       onclick={() => setFilters({favoritesOnly: !page.favoritesOnly})} />
</nav>

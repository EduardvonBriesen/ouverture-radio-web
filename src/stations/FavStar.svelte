<!-- A station's star: pressed for a favorite; a press makes it one, or no
     longer (kept on the Pi). Named for its station, the state in aria-pressed. -->
<script lang="ts">
  import Key from "../ui/Key.svelte";
  import {toggleFavorite} from "../radio/radio.svelte";
  import type {Station} from "../types";

  let {station, id}: {station: Station | undefined; id?: string} = $props();
</script>

<Key class="fav" {id} text="*" hidden={!station}
     aria-label="Favorite: {station?.name ?? ''}" aria-pressed={Boolean(station?.favorite)}
     word={station?.favorite ? "Unfavorite" : "Favorite"}
     onclick={() => { if (station) toggleFavorite(station.preset); }} />

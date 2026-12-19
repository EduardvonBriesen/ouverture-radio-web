<!-- The radio's keys, as words, spread over the row: START or STOP, the
     volume, MUTE, STANDBY (RESET in the browser build), and NOTE: the song
     playing noted, or no longer. A key's name starts with the text it shows. -->
<script lang="ts">
  import Key from "../ui/Key.svelte";
  import {justify} from "../ui/layout";
  import {notedNote, toggleNote} from "../notes/notes.svelte";
  import {STANDBY, currentSong, onKey, page, playing} from "./radio.svelte";

  const song = $derived(currentSong());
  const cmd = $derived(playing() ? "pause" : "go");   // one key: pause while playing or tuning, else play
</script>

<nav class="keys" aria-label="Radio" {@attach justify}>
  <Key id="playpause" data-cmd={cmd} text={cmd === "pause" ? "STOP" : "START"} onclick={() => onKey(cmd)} />
  <Key data-cmd="voldown" text="VOL-" aria-label="VOL-: volume down" word="VOL-" onclick={() => onKey("voldown")} />
  <Key data-cmd="volup" text="VOL+" aria-label="VOL+: volume up" word="VOL+" onclick={() => onKey("volup")} />
  <Key data-cmd="mute" id="mute" text="MUTE" aria-pressed={Boolean(page.state?.muted)} onclick={() => onKey("mute")} />
  <Key data-cmd="standby" text={STANDBY} onclick={() => onKey("standby")} />
  <Key id="note" text="NOTE" aria-label="Note the song playing" word="Note" aria-pressed={Boolean(song && notedNote(song))}
       onclick={() => void toggleNote(song)} />
</nav>

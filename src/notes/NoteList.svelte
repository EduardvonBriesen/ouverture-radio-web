<!-- The songs noted, in the globe's place: the search (words typed, each
     somewhere in a note: its titles, date, station or note), then the notes
     that match, newest first; a line when none does. -->
<script lang="ts">
  import type {HTMLAttributes} from "svelte/elements";
  import {matches, notes} from "./notes.svelte";
  import NoteItem from "./NoteItem.svelte";

  let rest: HTMLAttributes<HTMLElement> = $props();

  let list: HTMLOListElement;
  const shown = $derived(new Set(notes.list.filter(matches).map(n => n.id)));

  /** Escape clears the search, then leaves it; Enter leaves it (not while an
   * input method composes: its Enter picks the characters). */
  function searchKey(event: KeyboardEvent & {currentTarget: HTMLInputElement}) {
    if (event.isComposing || event.keyCode === 229) return;   // 229: Safari's composing Enter
    if (event.key === "Escape" && notes.search) {
      notes.search = "";
      event.preventDefault();
    } else if (event.key === "Enter" || event.key === "Escape") {
      event.currentTarget.blur();
    }
  }
</script>

<section id="notes" class="notes" {...rest}>
  <p class="notes-head"><input type="search" id="notes-search" class="note-text" placeholder="SEARCH"
         autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Search the notes: title, date, station, note"
         bind:value={notes.search} oninput={() => { list.scrollTop = 0; }} onkeydown={searchKey}></p>
  <ol id="notes-list" class="notes-list" bind:this={list}>
    {#each notes.list as note (note.id)}
      <NoteItem {note} hidden={!shown.has(note.id)} />
    {/each}
    <li class="notes-empty" hidden={shown.size > 0}>{notes.list.length ? "No note matches." : "Press NOTE while a song plays to keep it here."}</li>
  </ol>
</section>

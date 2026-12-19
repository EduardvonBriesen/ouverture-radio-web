<!-- A song noted: its title (editable in the browser build), Shazam's when
     it differs, when and where it was heard (the station plays when pressed,
     unless it is no longer in the list or was AirPlay), the song in a
     streaming service, and the note. Enter keeps a field, Escape puts it
     back as it was. -->
<script lang="ts">
  import Key from "../ui/Key.svelte";
  import {choose, page} from "../radio/radio.svelte";
  import type {Note} from "../types";
  import {EDIT_TITLES, chooseService, editNote, noteText, noteTime, notes, openSong, removeNote} from "./notes.svelte";

  let {note, hidden}: {note: Note; hidden: boolean} = $props();

  const fieldSized = CSS.supports("field-sizing", "content");
  const preset = $derived(page.state?.stations.find(s => s.name === note.station)?.preset);
  const identifying = $derived(note.status === "identifying");

  /** The song in the streaming services (Shazam's title matches best),
   * the one chosen once only; Spotify searches only with a login: its search. */
  const services = $derived.by(() => {
    const song = !note.status && (note.identified || note.title);
    if (!song) return [];
    const term = encodeURIComponent(song.replace(" - ", " "));
    return [
      {id: "apple", name: "apple music", title: "Apple Music", href: `https://music.apple.com/search?term=${term}`, song},
      {id: "spotify", name: "spotify", title: "Spotify", href: `https://open.spotify.com/search/${term}`, song},
    ].filter(s => !notes.service || notes.service === s.id);
  });

  /** The note's field as high as its text, where the browser does not size
   * it itself (field-sizing); a progressive enhancement, not needed to read it. */
  function fit(field: HTMLTextAreaElement) {
    if (fieldSized) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }
  const fitted = (field: HTMLTextAreaElement) => {
    if (page.view === "notes") fit(field);   // measured only while shown
  };

  /** Enter keeps a field (not while an input method composes: its Enter picks
   * the characters), Escape puts it back; no new line in a note. */
  function fieldKey(event: KeyboardEvent & {currentTarget: HTMLInputElement | HTMLTextAreaElement}, key: "title" | "note") {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229) return;   // 229: Safari's composing Enter
    if (event.key === "Escape") event.currentTarget.value = noteText(note, key);
    event.currentTarget.blur();
  }

  function openMusic(event: MouseEvent & {currentTarget: HTMLAnchorElement}, id: string, song: string) {
    chooseService(id);
    if (id !== "apple") return;       // the link itself
    event.preventDefault();
    void openSong(song, event.currentTarget.href);
  }
</script>

<li {hidden}>
  <p class="note-title">
    <input type="text" class="note-name" maxlength="300" enterkeyhint="done"
           autocomplete="off" spellcheck="false" aria-label="Title"
           value={note.title} placeholder={identifying ? "identifying..." : "not recognised"}
           readonly={!EDIT_TITLES || identifying}
           onchange={e => editNote(note.id, "title", e.currentTarget.value)} onkeydown={e => fieldKey(e, "title")}>
    <Key class="note-del" text="x" aria-label="Remove {note.title || 'the note'}" word="Remove" onclick={() => void removeNote(note.id)} />
  </p>
  {#if note.identified}<p class="note-alt">shazam: {note.identified}</p>{/if}
  <p class="note-meta">{noteTime(note.time)}{#if note.station}{" on "}{#if preset != null}<Key class="note-station" text={note.station} aria-label="Play {note.station}" onclick={() => choose(preset)} />{:else}<span class="note-station">{note.station}</span>{/if}{/if}{#if identifying && note.title}{" / identifying..."}{/if}{#each services as s (s.id)}{" / "}<a class="note-station" target="_blank" rel="noopener" href={s.href} title="{s.song} in {s.title}" onclick={e => openMusic(e, s.id, s.song)}>{s.name}</a>{/each}</p>
  <textarea class="note-text" placeholder="+ note" maxlength="300" rows="1"
            enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="Note"
            value={noteText(note, "note")} oninput={e => fit(e.currentTarget)}
            onchange={e => editNote(note.id, "note", e.currentTarget.value)} onkeydown={e => fieldKey(e, "note")}
            {@attach fitted}></textarea>
</li>

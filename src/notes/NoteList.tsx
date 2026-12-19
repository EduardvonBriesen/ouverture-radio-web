// The songs noted, in the globe's place: the search (words typed, each
// somewhere in a note: its titles, date, station or note), then the notes
// that match, newest first; a line when none does.

import type {HTMLAttributes, TargetedKeyboardEvent} from "preact";
import {useRef} from "preact/hooks";
import {Account} from "./Account";
import {NoteItem} from "./NoteItem";
import {ACCOUNTS, matches, notes} from "./notes";

/** Escape clears the search, then leaves it; Enter leaves it (not while an
 * input method composes: its Enter picks the characters). */
function searchKey(event: TargetedKeyboardEvent<HTMLInputElement>) {
  if (event.isComposing || event.keyCode === 229) return; // 229: Safari's composing Enter
  if (event.key === "Escape" && notes.search) {
    notes.search = "";
    event.preventDefault();
  } else if (event.key === "Enter" || event.key === "Escape") {
    event.currentTarget.blur();
  }
}

export function NoteList(props: HTMLAttributes<HTMLElement>) {
  const list = useRef<HTMLOListElement>(null);
  const shown = new Set(notes.list.filter(matches).map(n => n.id));
  return (
    <section id="notes" class="notes" {...props}>
      <p class="notes-head">
        <input
          type="search"
          id="notes-search"
          class="note-text"
          placeholder="SEARCH"
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          aria-label="Search the notes: title, date, station, note"
          value={notes.search}
          onInput={e => {
            notes.search = e.currentTarget.value;
            list.current!.scrollTop = 0;
          }}
          onKeyDown={searchKey}
        />
      </p>
      <ol class="notes-list" ref={list}>
        {notes.list.map(note => (
          <NoteItem key={note.id} note={note} hidden={!shown.has(note.id)} />
        ))}
        <li class="notes-empty" hidden={shown.size > 0}>
          {notes.list.length ? "No note matches." : "Press NOTE while a song plays to keep it here."}
        </li>
      </ol>
      {ACCOUNTS && <Account />}
    </section>
  );
}

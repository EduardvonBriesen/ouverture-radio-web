// A song noted: its title (editable in the browser build), Shazam's when
// it differs, when and where it was heard (the station plays when pressed,
// unless it is no longer in the list or was AirPlay), the song in a
// streaming service, and the note. Enter keeps a field, Escape puts it
// back as it was.

import {Fragment, type TargetedKeyboardEvent, type TargetedMouseEvent} from "preact";
import {useLayoutEffect, useRef} from "preact/hooks";
import {choose, page} from "../radio/radio";
import type {Note} from "../types";
import {Key} from "../ui/Key";
import {EDIT_TITLES, chooseService, editNote, noteText, noteTime, notes, openSong, removeNote} from "./notes";

const FIELD_SIZED = CSS.supports("field-sizing", "content");

type Field = HTMLInputElement | HTMLTextAreaElement;

/** A field given `value` when it changes, not on every render: what is
 * being typed stays while the page renders again (a new state). */
function useValue<T extends Field>(value: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    ref.current!.value = value;
  }, [value]);
  return ref;
}

/** The note's field as high as its text, where the browser does not size
 * it itself (field-sizing); a progressive enhancement, not needed to read it. */
function fit(field: HTMLTextAreaElement) {
  if (FIELD_SIZED) return;
  field.style.height = "auto";
  field.style.height = `${field.scrollHeight}px`;
}

/** Enter keeps a field (not while an input method composes: its Enter picks
 * the characters), Escape puts it back; no new line in a note. */
function fieldKey(event: TargetedKeyboardEvent<Field>, note: Note, key: "title" | "note") {
  if (event.key !== "Enter" && event.key !== "Escape") return;
  event.preventDefault();
  if (event.isComposing || event.keyCode === 229) return; // 229: Safari's composing Enter
  if (event.key === "Escape") event.currentTarget.value = noteText(note, key);
  event.currentTarget.blur();
}

function openMusic(event: TargetedMouseEvent<HTMLAnchorElement>, id: string, song: string) {
  chooseService(id);
  if (id !== "apple") return; // the link itself
  event.preventDefault();
  void openSong(song, event.currentTarget.href);
}

export function NoteItem({note, hidden}: {note: Note; hidden: boolean}) {
  const title = useValue<HTMLInputElement>(note.title);
  const text = useValue<HTMLTextAreaElement>(noteText(note, "note"));
  const preset = page.state?.stations.find(s => s.name === note.station)?.preset;
  const identifying = note.status === "identifying";
  useLayoutEffect(() => {
    // measured only while shown
    if (page.view === "notes") fit(text.current!);
  }, [page.view, noteText(note, "note")]);

  // the song in the streaming services (Shazam's title matches best), the
  // one chosen once only; Spotify searches only with a login: its search
  const song = !note.status && (note.identified || note.title);
  const term = song ? encodeURIComponent(song.replace(" - ", " ")) : "";
  const services = !song
    ? []
    : [
        {id: "apple", name: "apple music", title: "Apple Music", href: `https://music.apple.com/search?term=${term}`},
        {id: "spotify", name: "spotify", title: "Spotify", href: `https://open.spotify.com/search/${term}`},
      ].filter(s => !notes.service || notes.service === s.id);

  return (
    <li hidden={hidden}>
      <p class="note-title">
        <input
          type="text"
          class="note-name"
          maxlength={300}
          enterkeyhint="done"
          autocomplete="off"
          spellcheck={false}
          aria-label="Title"
          ref={title}
          placeholder={identifying ? "identifying..." : "not recognised"}
          readonly={!EDIT_TITLES || identifying}
          onChange={e => editNote(note.id, "title", e.currentTarget.value)}
          onKeyDown={e => fieldKey(e, note, "title")}
        />
        <Key
          class="note-del"
          text="x"
          aria-label={`Remove ${note.title || "the note"}`}
          word="Remove"
          onClick={() => void removeNote(note.id)}
        />
      </p>
      {note.identified && <p class="note-alt">shazam: {note.identified}</p>}
      <p class="note-meta">
        {noteTime(note.time)}
        {note.station && (
          <>
            {" on "}
            {preset != null ? (
              <Key
                class="note-station"
                text={note.station}
                aria-label={`Play ${note.station}`}
                onClick={() => choose(preset)}
              />
            ) : (
              <span class="note-station">{note.station}</span>
            )}
          </>
        )}
        {identifying && note.title && " / identifying..."}
        {song &&
          services.map(s => (
            <Fragment key={s.id}>
              {" / "}
              <a
                class="note-station"
                target="_blank"
                rel="noopener"
                href={s.href}
                title={`${song} in ${s.title}`}
                onClick={e => openMusic(e, s.id, song)}
              >
                {s.name}
              </a>
            </Fragment>
          ))}
      </p>
      <textarea
        class="note-text"
        placeholder="+ note"
        maxlength={300}
        rows={1}
        ref={text}
        enterkeyhint="done"
        autocomplete="off"
        spellcheck={false}
        aria-label="Note"
        onInput={e => fit(e.currentTarget)}
        onChange={e => editNote(note.id, "note", e.currentTarget.value)}
        onKeyDown={e => fieldKey(e, note, "note")}
      />
    </li>
  );
}

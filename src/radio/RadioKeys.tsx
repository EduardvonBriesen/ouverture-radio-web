// The radio's keys, as words, spread over the row: START or STOP, the
// volume, MUTE, STANDBY (RESET in the browser build), and NOTE: the song
// playing noted, or no longer. A key's name starts with the text it shows.

import {notedNote, toggleNote} from "../notes/notes";
import {Key} from "../ui/Key";
import {justify} from "../ui/layout";
import {STANDBY, currentSong, onKey, page, playing} from "./radio";

export function RadioKeys() {
  const song = currentSong();
  const cmd = playing() ? "pause" : "go"; // one key: pause while playing or tuning, else play
  return (
    <nav class="keys" aria-label="Radio" ref={justify}>
      <Key id="playpause" data-cmd={cmd} text={cmd === "pause" ? "STOP" : "START"} onClick={() => onKey(cmd)} />
      <Key data-cmd="voldown" text="VOL-" aria-label="VOL-: volume down" word="VOL-" onClick={() => onKey("voldown")} />
      <Key data-cmd="volup" text="VOL+" aria-label="VOL+: volume up" word="VOL+" onClick={() => onKey("volup")} />
      <Key
        data-cmd="mute"
        id="mute"
        text="MUTE"
        aria-pressed={Boolean(page.state?.muted)}
        onClick={() => onKey("mute")}
      />
      <Key data-cmd="standby" text={STANDBY} onClick={() => onKey("standby")} />
      <Key
        id="note"
        text="NOTE"
        aria-label="Note the song playing"
        word="Note"
        aria-pressed={Boolean(song && notedNote(song))}
        onClick={() => void toggleNote(song)}
      />
    </nav>
  );
}

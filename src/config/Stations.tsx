// The admin role's own section, under the account (Config.tsx; shown only
// when config/admin.ts's isAdmin is true): every station, preset
// ascending, as the list above shows them (stations/StationList.tsx,
// StationRow.tsx), hidden ones too, dimmed. A row opens below the list (as
// a station's own does: stations/Info.tsx): its fields editable (its
// number among them, typed or moved up/down past the one next to it:
// either way traded with whichever station has it already, the number and
// its place always the same), "hide" (kept, off every listener's list,
// reversible) or "delete" (gone for good) there too. "add a station" the
// same, blank: the server gives it the next preset
// (netlify/functions/adminStations.mts).

import "./Stations.css";
import "../stations/StationList.css";
import "../stations/StationRow.css";
import "../stations/FavStar.css";
import type {TargetedEvent, TargetedKeyboardEvent} from "preact";
import {useEffect, useState} from "preact/hooks";
import type {StoredStation} from "../types";
import {fetchAdminStations, fillGap, moveStation, removeStation, saveStation} from "../api/adminStations";
import {pad} from "../lib/text";
import {CONTINENTS} from "../radio/radio";
import {Key} from "../ui/Key";

const RULE = "-".repeat(120); // cut to the column's width (App.tsx's own)

const matches = (station: StoredStation, search: string) =>
  !search || station.name.toLowerCase().includes(search) || station.city.toLowerCase().includes(search);

/** Escape clears the search, then leaves it; Enter leaves it (as NoteList.tsx's own). */
function searchKey(event: TargetedKeyboardEvent<HTMLInputElement>, search: string, setSearch: (v: string) => void) {
  if (event.isComposing || event.keyCode === 229) return; // 229: Safari's composing Enter
  if (event.key === "Escape" && search) {
    setSearch("");
    event.preventDefault();
  } else if (event.key === "Enter" || event.key === "Escape") {
    event.currentTarget.blur();
  }
}

type Draft = Omit<StoredStation, "preset"> & {preset?: number};

const BLANK: Draft = {name: "", city: "", continent: "", website: "", description: "", url: "", lat: null, lon: null};

function Field({
  label,
  value,
  onInput,
  type = "text",
}: {
  label: string;
  value: string;
  onInput: (value: string) => void;
  type?: "text" | "number" | "textarea";
}) {
  const onChange = (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => onInput(e.currentTarget.value);
  return (
    <label class={type === "textarea" ? "admin-field admin-field-area" : "admin-field"}>
      <span>{label}</span>
      {type === "textarea" ? (
        <textarea class="field" rows={6} value={value} onInput={onChange} />
      ) : type === "number" ? (
        // text, not number: a number field tells no caret's place either (ui/Caret.tsx)
        <input class="field" type="text" inputmode="decimal" value={value} onInput={onChange} />
      ) : (
        <input class="field" type="text" value={value} onInput={onChange} />
      )}
    </label>
  );
}

/** One continent, picked as the filters' own are (stations/Filters.tsx):
 * a key each, the one chosen lit; always one of them, so no toggling off. */
function ContinentField({value, onChange}: {value: string; onChange: (v: string) => void}) {
  return (
    <div class="admin-field admin-continent-field">
      <span>cont.</span>
      <div class="key-row">
        {CONTINENTS.map(([name, label]) => (
          <Key key={name} text={label} spelledOut={name} aria-pressed={value === name} onClick={() => onChange(name)} />
        ))}
      </div>
    </div>
  );
}

/** lat and lon, one line: a place's two halves, not two fields of their own. */
function LatLonField({draft, onChange}: {draft: Draft; onChange: (next: Draft) => void}) {
  const set = <K extends "lat" | "lon">(key: K, value: Draft[K]) => onChange({...draft, [key]: value});
  return (
    <div class="admin-field">
      <span>lat</span>
      <input
        class="field"
        type="text"
        inputmode="decimal"
        value={draft.lat == null ? "" : String(draft.lat)}
        onInput={e => set("lat", e.currentTarget.value === "" ? null : Number(e.currentTarget.value))}
      />
      <span>lon</span>
      <input
        class="field"
        type="text"
        inputmode="decimal"
        value={draft.lon == null ? "" : String(draft.lon)}
        onInput={e => set("lon", e.currentTarget.value === "" ? null : Number(e.currentTarget.value))}
      />
    </div>
  );
}

function StationForm({
  draft,
  onChange,
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  draft: Draft;
  onChange: (next: Draft) => void;
  /** Only an existing station (its own place among the others) can be moved. */
  onMove?: (by: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({...draft, [key]: value});
  return (
    <div class="admin-form">
      <label class="admin-field">
        <span>num</span>
        <input
          class="field"
          type="text"
          inputmode="numeric"
          value={draft.preset == null ? "" : String(draft.preset)}
          onInput={e => set("preset", e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))}
        />
        {onMove && (
          <>
            <Key text="UP" disabled={!canMoveUp} onClick={() => onMove(-1)} />
            <Key text="DOWN" disabled={!canMoveDown} onClick={() => onMove(1)} />
          </>
        )}
      </label>
      <Field label="name" value={draft.name} onInput={v => set("name", v)} />
      <Field label="url" value={draft.url} onInput={v => set("url", v)} />
      <Field label="city" value={draft.city} onInput={v => set("city", v)} />
      <ContinentField value={draft.continent} onChange={v => set("continent", v)} />
      <LatLonField draft={draft} onChange={onChange} />
      <Field label="web" value={draft.website} onInput={v => set("website", v)} />
      <Field label="insta" value={draft.instagram ?? ""} onInput={v => set("instagram", v || undefined)} />
      <Field label="desc" type="textarea" value={draft.description} onInput={v => set("description", v)} />
    </div>
  );
}

export function Stations() {
  const [list, setList] = useState<StoredStation[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null); // a preset, -1 adding, null: none
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    void fetchAdminStations()
      .then(setList)
      .catch(() => setMessage("the stations did not load"));
  }, []);

  function edit(station: StoredStation) {
    setMessage("");
    setEditing(station.preset);
    setDraft(station);
  }
  /** Blank; a number clicked empty (DELETE leaves its gap, still shown):
   * that one, kept if it still is when saved. */
  function add(preset?: number) {
    setMessage("");
    setEditing(-1);
    setDraft(preset ? {...BLANK, preset} : BLANK);
  }
  async function save() {
    // adding: a number typed must still be free (else PUT would edit that
    // station in place instead of adding this one under it)
    if (editing === -1 && draft.preset != null && list!.some(s => s.preset === draft.preset)) {
      setMessage("that number is taken");
      return;
    }
    try {
      // an existing station: its other fields first, under its own number
      // still (PUT matches by preset); moved after, if the number itself changed
      let next = await saveStation(editing != null && editing > 0 ? {...draft, preset: editing} : draft);
      if (editing != null && editing > 0 && draft.preset != null && draft.preset !== editing)
        next = await moveStation(editing, draft.preset);
      setList(next);
      setEditing(null);
    } catch {
      setMessage("not saved");
    }
  }
  async function toggleHidden(station: StoredStation) {
    try {
      setList(await saveStation({...station, hidden: !station.hidden}));
    } catch {
      setMessage("not changed");
    }
  }
  async function remove(preset: number) {
    try {
      setList(await removeStation(preset));
      if (editing === preset) setEditing(null);
    } catch {
      setMessage("not removed");
    }
  }
  /** A station a row up or down: its preset traded with the one it passes
   * (list is always preset ascending: the server sends it that way); still
   * the one shown below, under its new preset now. */
  async function move(preset: number, by: -1 | 1) {
    const other = list![list!.findIndex(s => s.preset === preset) + by];
    if (!other) return;
    try {
      setList(await moveStation(preset, other.preset));
      if (editing === preset) setEditing(other.preset);
    } catch {
      setMessage("not moved");
    }
  }
  /** An empty number closed: every station after it moved up one past it,
   * so whichever was next now fills it - the one being edited among them,
   * if it was, still selected under its new number. */
  async function fill(at: number) {
    try {
      setList(await fillGap(at));
      if (editing != null && editing > at) setEditing(editing - 1);
    } catch {
      setMessage("not filled");
    }
  }

  if (!list) return <p class="config-line">{message || "loading the stations..."}</p>;

  const selected = editing != null && editing !== -1 ? list.find(s => s.preset === editing) : undefined;
  const at = selected ? list.indexOf(selected) : -1;
  const typed = search.toLowerCase();
  // every number up to the highest kept: a station's row, or its gap (DELETE's,
  // or never taken yet), left empty, not closed up - the number still shown
  const maxPreset = list.reduce((m, s) => Math.max(m, s.preset), 0);
  const rows = Array.from({length: maxPreset}, (_, i) => list.find(s => s.preset === i + 1));
  const visible = (station: StoredStation | undefined) => (station ? matches(station, typed) : !search);
  const anyShown = rows.some(visible);

  return (
    <div class="admin-stations">
      <div class="rule" aria-hidden="true">
        {RULE}
      </div>
      <p class="admin-search-row">
        <input
          type="search"
          class="field admin-search"
          placeholder="search"
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          aria-label="Search the stations: name, city"
          value={search}
          onInput={e => setSearch(e.currentTarget.value)}
          onKeyDown={e => searchKey(e, search, setSearch)}
        />
        <Key text="NEW" aria-pressed={editing === -1} onClick={() => add()} />
      </p>
      <ol class="stations">
        {rows.map((station, i) => {
          const preset = i + 1;
          return (
            <li key={preset} hidden={!visible(station)}>
              <button
                type="button"
                class={
                  station
                    ? editing === preset
                      ? "station lit"
                      : station.hidden
                        ? "station dim"
                        : "station"
                    : "station dim"
                }
                onClick={() => (station ? edit(station) : add(preset))}
              >
                <span class="name">
                  <span class="num">{pad(preset)} </span>
                  {station?.name ?? "empty"}
                </span>
                <span class="city">{station?.city}</span>
              </button>
              {!station && (
                <Key
                  class="fav"
                  text="fill"
                  aria-label={`Fill ${pad(preset)}: move every station after it up one`}
                  disabled={preset >= maxPreset}
                  onClick={() => void fill(preset)}
                />
              )}
            </li>
          );
        })}
        <li class="stations-empty" hidden={anyShown}>
          No station matches.
        </li>
      </ol>

      <div class="rule" aria-hidden="true">
        {RULE}
      </div>

      {/* the one chosen above, or a new one: its fields, as a station's own
          info opens below the list (stations/Info.tsx); hide (kept,
          reversible) and delete (gone for good) here too, not in its row */}
      <div class="admin-detail">
        {editing === -1 || selected ? (
          <>
            <p class="admin-detail-head">
              {editing === -1 ? "a new station" : `${pad(selected!.preset)} ${selected!.name}`}
            </p>
            <StationForm
              draft={draft}
              onChange={setDraft}
              onMove={selected && (by => void move(selected.preset, by))}
              canMoveUp={at > 0}
              canMoveDown={at < list.length - 1}
            />
            <div class="config-line admin-actions">
              <Key text="SAVE" onClick={() => void save()} />
              <Key text="CANCEL" onClick={() => setEditing(null)} />
              {selected && (
                <>
                  <Key
                    text={selected.hidden ? "SHOW" : "HIDE"}
                    aria-pressed={selected.hidden}
                    onClick={() => void toggleHidden(selected)}
                  />
                  <Key text="DELETE" onClick={() => void remove(selected.preset)} />
                </>
              )}
            </div>
          </>
        ) : (
          <p class="config-line">Choose a station above to edit it, or add a new one.</p>
        )}
      </div>
      <p class="account-error" role="status">
        {message}
      </p>
    </div>
  );
}

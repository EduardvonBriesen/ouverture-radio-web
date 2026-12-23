// The admin role's own section, under the account (Config.tsx; shown only
// when config/admin.ts's isAdmin is true): every station, hidden ones too,
// a row each. A row's name opens it, its fields editable; "hide" (kept, off
// every listener's list, reversible) or "delete" (gone for good) beside it.
// "add a station" below the list, the same fields, no preset: the server
// gives it the next one (netlify/functions/adminStations.mts).

import "./Stations.css";
import type {TargetedEvent} from "preact";
import {useEffect, useState} from "preact/hooks";
import type {StoredStation} from "../types";
import {fetchAdminStations, removeStation, saveStation} from "../api/adminStations";
import {Key} from "../ui/Key";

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
  type?: "text" | "number";
}) {
  const onChange = (e: TargetedEvent<HTMLInputElement>) => onInput(e.currentTarget.value);
  return (
    <label class="admin-field">
      {label}
      {type === "number" ? (
        <input class="field" type="number" value={value} onInput={onChange} />
      ) : (
        <input class="field" type="text" value={value} onInput={onChange} />
      )}
    </label>
  );
}

function StationForm({draft, onChange}: {draft: Draft; onChange: (next: Draft) => void}) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({...draft, [key]: value});
  return (
    <div class="admin-form">
      <Field label="name" value={draft.name} onInput={v => set("name", v)} />
      <Field label="city" value={draft.city} onInput={v => set("city", v)} />
      <Field label="continent" value={draft.continent} onInput={v => set("continent", v)} />
      <Field label="website" value={draft.website} onInput={v => set("website", v)} />
      <Field label="instagram" value={draft.instagram ?? ""} onInput={v => set("instagram", v || undefined)} />
      <Field label="description" value={draft.description} onInput={v => set("description", v)} />
      <Field label="stream url" value={draft.url} onInput={v => set("url", v)} />
      <Field
        label="lat"
        type="number"
        value={draft.lat == null ? "" : String(draft.lat)}
        onInput={v => set("lat", v === "" ? null : Number(v))}
      />
      <Field
        label="lon"
        type="number"
        value={draft.lon == null ? "" : String(draft.lon)}
        onInput={v => set("lon", v === "" ? null : Number(v))}
      />
    </div>
  );
}

export function Stations() {
  const [list, setList] = useState<StoredStation[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null); // a preset, -1 adding, null: no form open
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [message, setMessage] = useState("");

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
  function add() {
    setMessage("");
    setEditing(-1);
    setDraft(BLANK);
  }
  async function save() {
    try {
      setList(await saveStation(editing != null && editing > 0 ? {...draft, preset: editing} : draft));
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

  if (!list) return <p class="config-line">{message || "loading the stations..."}</p>;

  return (
    <div class="admin-stations">
      <p class="config-line admin-head">Stations, the admin role's: {list.length}.</p>
      <ul class="admin-list">
        {list.map(station => (
          <li key={station.preset} class={station.hidden ? "admin-row admin-hidden" : "admin-row"}>
            <p class="admin-row-head">
              <button type="button" class="admin-name" onClick={() => edit(station)}>
                {station.preset}. {station.name} — {station.city}
              </button>
              <Key
                text={station.hidden ? "show" : "hide"}
                aria-pressed={station.hidden}
                onClick={() => void toggleHidden(station)}
              />
              <Key text="delete" onClick={() => void remove(station.preset)} />
            </p>
            {editing === station.preset && (
              <>
                <StationForm draft={draft} onChange={setDraft} />
                <p class="config-line">
                  <Key text="save" onClick={() => void save()} /> <Key text="cancel" onClick={() => setEditing(null)} />
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
      <p class="config-line">
        {editing === -1 ? (
          <Key text="cancel" onClick={() => setEditing(null)} />
        ) : (
          <Key text="add a station" onClick={add} />
        )}
      </p>
      {editing === -1 && (
        <>
          <StationForm draft={draft} onChange={setDraft} />
          <p class="config-line">
            <Key text="save" onClick={() => void save()} />
          </p>
        </>
      )}
      <p class="account-error" role="status">
        {message}
      </p>
    </div>
  );
}

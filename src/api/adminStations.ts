// The admin's own calls (netlify/functions/adminStations.mts): every
// station, preset ascending, hidden ones included; one added or edited;
// one removed for good; two, swapped. config/Stations.tsx uses these.
// Nothing here checks the admin role, the function does (a non-admin's
// call: 403, thrown).

import type {StoredStation} from "../types";

async function call(input: RequestInit & {method: string; url?: string}): Promise<StoredStation[]> {
  const {url, ...init} = input;
  const response = await fetch(url ?? "/api/admin/stations", init);
  if (!response.ok) throw new Error(`stations: HTTP ${response.status}`);
  return response.json();
}

export const fetchAdminStations = (): Promise<StoredStation[]> => call({method: "GET"});

/** `station.preset` matching one kept already: edited in place; else added,
 * the next preset assigned to it. */
export const saveStation = (station: Omit<StoredStation, "preset"> & {preset?: number}): Promise<StoredStation[]> =>
  call({method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify(station)});

export const removeStation = (preset: number): Promise<StoredStation[]> =>
  call({method: "DELETE", url: `/api/admin/stations?preset=${preset}`});

/** `a` and `b`'s presets traded: each still where its number says. */
export const swapStations = (a: number, b: number): Promise<StoredStation[]> =>
  call({method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({a, b})});

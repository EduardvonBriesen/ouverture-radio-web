// The stations kept (Netlify Blobs, "stations"): none yet, the file
// (src/api/stations.json) they started as. netlify/functions/stations.mts
// reads them for every listener (GET /stations.json); adminStations.mts
// writes them for the admin role.

import {getStore} from "@netlify/blobs";
import SEED from "../src/api/stations.json" with {type: "json"};
import type {StoredStation} from "../src/types";

const KEY = "list";
const store = () => getStore({name: "stations", consistency: "strong"});

export async function readStations(): Promise<StoredStation[]> {
  const kept = await store().get(KEY, {type: "json"});
  return (kept as StoredStation[] | null) ?? (SEED as StoredStation[]);
}

/** Read, change, write only if no admin wrote meanwhile (as
 * netlify/functions/account.mts): else again. */
export async function writeStations(mutate: (list: StoredStation[]) => StoredStation[]): Promise<StoredStation[]> {
  for (let tries = 0; tries < 5; tries++) {
    const kept = await store().getWithMetadata(KEY, {type: "json"});
    const current = (kept?.data as StoredStation[] | undefined) ?? (SEED as StoredStation[]);
    const next = mutate(current);
    const {modified} = await store().setJSON(KEY, next, kept ? {onlyIfMatch: kept.etag} : {onlyIfNew: true});
    if (modified) return next;
  }
  throw new Error("busy, again later");
}

// Station editing, the admin role only (app_metadata.roles, Netlify
// Identity): every station, preset ascending, hidden ones included (GET);
// one added or edited in place (PUT, matched by its preset when it has one
// already; a free preset sent with it kept, a number clicked empty in the
// gaps DELETE leaves - else the next after the highest); one removed for
// good (DELETE, its number left empty, not renumbered past it); two,
// swapped (PATCH): the number and its place are always the same (byPreset,
// netlify/stations.ts), so moving a station up or down means trading
// presets with the one it passes, not reordering apart from them.
// netlify/functions/stations.mts (GET /stations.json) and the browser
// build (src/api/browser.ts) pick up a change within a minute.
//
//   GET    /api/admin/stations                   200 [StoredStation]
//   PUT    /api/admin/stations   body: a station   200 [StoredStation]   400: not a station
//   DELETE /api/admin/stations?preset=N           200 [StoredStation]   400: no such station
//   PATCH  /api/admin/stations   body: {a, b}       200 [StoredStation]   400: not two kept presets
//   403: not signed in as an admin

import {getUser} from "@netlify/identity";
import type {StoredStation} from "../../src/types";
import {byPreset, isAdmin, parseStation, swapPresets} from "../stations";
import {readStations, writeStations} from "../stationsStore";

export default async (req: Request): Promise<Response> => {
  if (!isAdmin(await getUser())) return new Response("not an admin", {status: 403});
  const sent = (list: StoredStation[]) => Response.json(byPreset(list), {headers: {"Cache-Control": "no-store"}});

  if (req.method === "GET") return sent(await readStations());

  if (req.method === "PUT") {
    const station = parseStation(await req.json().catch(() => null));
    if (!station) return new Response("not a station", {status: 400});
    return sent(
      await writeStations(current => {
        const at = current.findIndex(s => s.preset === station.preset);
        if (at === -1) {
          // a number clicked empty: that one, still free; else the next after the highest
          const preset =
            station.preset != null && !current.some(s => s.preset === station.preset)
              ? station.preset
              : Math.max(0, ...current.map(s => s.preset)) + 1;
          return [...current, {...station, preset}];
        }
        const next = [...current];
        next[at] = {...station, preset: current[at].preset};
        return next;
      }),
    );
  }

  if (req.method === "DELETE") {
    const preset = Number(new URL(req.url).searchParams.get("preset"));
    if (!(await readStations()).some(s => s.preset === preset)) return new Response("no such station", {status: 400});
    return sent(await writeStations(current => current.filter(s => s.preset !== preset)));
  }

  if (req.method === "PATCH") {
    const body = (await req.json().catch(() => null)) as {a?: unknown; b?: unknown} | null;
    const {a, b} = body ?? {};
    if (typeof a !== "number" || typeof b !== "number" || !swapPresets(await readStations(), a, b))
      return new Response("not two kept presets", {status: 400});
    return sent(await writeStations(current => swapPresets(current, a, b) ?? current));
  }

  return new Response("GET, PUT, DELETE or PATCH", {status: 405});
};

// the admin's own browser only: a generous limit, just so a leaked token can't be scripted against it
export const config = {
  path: "/api/admin/stations",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

// Station editing, the admin role only (app_metadata.roles, Netlify
// Identity): every station, hidden ones included (GET); one added or edited
// in place (PUT, matched by its preset when it has one already); one
// removed for good (DELETE). netlify/functions/stations.mts (GET
// /stations.json) and the browser build (src/api/browser.ts) pick up a
// change within a minute.
//
//   GET    /api/admin/stations                  200 [StoredStation]
//   PUT    /api/admin/stations   body: a station  200 [StoredStation]   400: not a station
//   DELETE /api/admin/stations?preset=N          200 [StoredStation]   400: no such station
//   403: not signed in as an admin

import {getUser} from "@netlify/identity";
import {isAdmin, parseStation} from "../stations";
import {readStations, writeStations} from "../stationsStore";

export default async (req: Request): Promise<Response> => {
  if (!isAdmin(await getUser())) return new Response("not an admin", {status: 403});
  const sent = (list: unknown) => Response.json(list, {headers: {"Cache-Control": "no-store"}});

  if (req.method === "GET") return sent(await readStations());

  if (req.method === "PUT") {
    const station = parseStation(await req.json().catch(() => null));
    if (!station) return new Response("not a station", {status: 400});
    return sent(
      await writeStations(current => {
        const at = current.findIndex(s => s.preset === station.preset);
        if (at === -1) return [...current, {...station, preset: Math.max(0, ...current.map(s => s.preset)) + 1}];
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

  return new Response("GET, PUT or DELETE", {status: 405});
};

// the admin's own browser only: a generous limit, just so a leaked token can't be scripted against it
export const config = {
  path: "/api/admin/stations",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

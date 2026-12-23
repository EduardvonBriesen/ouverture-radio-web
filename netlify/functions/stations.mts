// The stations, public (GET /stations.json, as a page's own address would
// read a static file): every one the admin has not hidden
// (netlify/functions/adminStations.mts), in the shape this repo and
// beo-sat-radio (its stations_url) already parse. Takes the place of the
// file vite.config.ts once published at this same address: Netlify runs a
// path's function before it looks for a static file there, so an admin's
// edit reaches it at once, no build needed.
//
//   GET /stations.json   200 [Station] (preset, name, city, lat, lon,
//                        continent, website, instagram, description)

import {publicFields} from "../stations";
import {readStations} from "../stationsStore";

export default async (req: Request): Promise<Response> => {
  if (req.method !== "GET") return new Response("GET only", {status: 405});
  return Response.json(publicFields(await readStations()), {headers: {"Cache-Control": "no-store"}});
};

// read often (every device, and beo-sat-radio polling it): 60 a minute an address
export const config = {
  path: "/stations.json",
  rateLimit: {windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

// A user's handle (netlify/handles.ts): the name the others see them by on the map
// (here.mts), one user's only. Hidden: not shown, the handle kept.
//
//   GET /api/handle?name=ana     200 {"free": true}   (anyone: JOIN checks before)
//   GET /api/handle              200 {"handle": "ana" | "", "hidden": false}
//   PUT /api/handle body: {"handle"?: "ana", "hidden"?: true}
//                                200 as GET; 409 taken; 400 not a handle
//   401: not signed in (but ?name=)

import {getUser} from "@netlify/identity";
import {asHandle, handleError} from "../../src/lib/listeners";
import {profiles, type Profile} from "../handles";

export default async (req: Request): Promise<Response> => {
  const store = profiles();
  const name = new URL(req.url).searchParams.get("name");
  if (req.method === "GET" && name !== null) {
    const handle = asHandle(name);
    const free = !handleError(handle) && !(await store.get(`name/${handle}`));
    return Response.json({free}, {headers: {"Cache-Control": "no-store"}});
  }
  if (req.method !== "GET" && req.method !== "PUT") return new Response("GET or PUT", {status: 405});
  const user = await getUser();
  if (!user) return new Response("not signed in", {status: 401});
  const kept: Profile = {handle: "", hidden: false, ...(await store.get(`user/${user.id}`, {type: "json"}))};
  if (req.method === "GET") return Response.json(kept, {headers: {"Cache-Control": "no-store"}});

  let body: Partial<Record<keyof Profile, unknown>>;
  try {
    body = (await req.json()) ?? {};
  } catch {
    return new Response("not JSON", {status: 400});
  }
  const next = {...kept};
  if (typeof body.hidden === "boolean") next.hidden = body.hidden;
  if (body.handle !== undefined) {
    const handle = typeof body.handle === "string" ? asHandle(body.handle) : "";
    const wrong = handleError(handle);
    if (wrong) return new Response(wrong, {status: 400});
    if (handle !== kept.handle) {
      // claimed only if no one has it: the first to write it
      const {modified} = await store.setJSON(`name/${handle}`, {user: user.id}, {onlyIfNew: true});
      const owner = modified ? user.id : (await store.get(`name/${handle}`, {type: "json"}))?.user;
      if (owner !== user.id) return new Response("taken", {status: 409});
      if (kept.handle) await store.delete(`name/${kept.handle}`);
      next.handle = handle;
    }
  }
  await store.setJSON(`user/${user.id}`, next);
  return Response.json(next, {headers: {"Cache-Control": "no-store"}});
};

// set at JOIN and in the config, checked as typed: 30 a minute an address
export const config = {
  path: "/api/handle",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

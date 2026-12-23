// The live channel's token: a signed-in user's device (a browser, the Pi with
// its login) gets an Ably token for the user's channel, where the devices say
// what they play and take commands (src/api/live.ts); signed out (a guest's
// browser with a handle), for the listeners' only: no channel of its own.
//
//   GET /api/live?device=<id>
//   200 {"token", "expires" (ms), "channel": "account:<user id>" | "" (a guest),
//        "net": the caller's network, hashed (netOf; "" for a guest)}
//   400: no device; 503: no ABLY_API_KEY

import {getUser} from "@netlify/identity";
import {DEVICE, channelOf, netOf, tokenRequest} from "../live";

const ABLY = "https://main.realtime.ably.net";

export default async (req: Request, context: {ip: string}): Promise<Response> => {
  if (req.method !== "GET") return new Response("GET only", {status: 405});
  const user = await getUser();
  const device = new URL(req.url).searchParams.get("device") ?? "";
  if (!DEVICE.test(device)) return new Response("no device", {status: 400});
  const key = process.env.ABLY_API_KEY;
  if (!key?.includes(":")) return new Response("no ABLY_API_KEY", {status: 503});

  const channel = user ? channelOf(user.id) : "";
  const request = tokenRequest(key, channel, user ? `${user.id}:${device}` : `guest:${device}`);
  const response = await fetch(`${ABLY}/keys/${encodeURIComponent(request.keyName)}/requestToken`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    console.warn("ably:", response.status, await response.text());
    return new Response("no token", {status: 502});
  }
  const {token, expires} = (await response.json()) as {token: string; expires: number};
  const net = user ? netOf(user.id, context.ip) : "";
  return Response.json({token, expires, channel, net}, {headers: {"Cache-Control": "no-store"}});
};

// a device asks once an hour, and when it comes back: 30 a minute an address
export const config = {
  path: "/api/live",
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"]},
};

// The live channel's token (netlify/functions/live.mts): a signed Ably token
// request, for one user's channel only. Signed here with the key's secret, so
// the key never leaves the function.

import {createHash, createHmac, randomBytes} from "node:crypto";
import {LISTENERS} from "../src/lib/listeners";

export const TTL_MS = 60 * 60 * 1000; // an hour: the page asks again before
export const DEVICE = /^[\w-]{1,40}$/; // a device's id, as the page and the Pi make it

/** The user's channel: every device of theirs, and no one else's. */
export const channelOf = (userId: string) => `account:${userId}`;

export interface TokenRequest {
  keyName: string;
  ttl: number;
  capability: string;
  clientId: string;
  timestamp: number;
  nonce: string;
  mac: string;
}

/** A token request for `channel` (publish and subscribe; "": none, a guest's)
 * and the listeners' (subscribe: only here.mts says who listens where), as `clientId`, signed
 * with the key ("keyName:secret") as Ably's token request spec says. */
export function tokenRequest(
  key: string,
  channel: string,
  clientId: string,
  timestamp = Date.now(),
  nonce = randomBytes(16).toString("hex"),
): TokenRequest {
  const at = key.indexOf(":");
  const keyName = key.slice(0, at),
    secret = key.slice(at + 1);
  const capability = JSON.stringify({
    ...(channel && {[channel]: ["publish", "subscribe"]}),
    [LISTENERS]: ["subscribe"],
  });
  const text = [keyName, TTL_MS, capability, clientId, timestamp, nonce].map(field => `${field}\n`).join("");
  const mac = createHmac("sha256", secret).update(text).digest("base64");
  return {keyName, ttl: TTL_MS, capability, clientId, timestamp, nonce, mac};
}

/** The network an address is on: an IPv4 address itself, an IPv6 one's /64
 * (as a home's router hands out), "" when it is neither. */
export function networkOf(ip: string): string {
  ip = ip.split("%")[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip;
  if (!/^[\da-f:]+$/i.test(ip) || !ip.includes(":")) return "";
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [],
    t = tail ? tail.split(":") : [];
  const groups = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return groups
    .slice(0, 4)
    .map(g => parseInt(g, 16).toString(16))
    .join(":");
}

/** The caller's network as the user's devices compare it (the Ouverture
 * listed only to a browser on its own network): hashed with the user's id, so
 * no address goes on the channel. */
export const netOf = (userId: string, ip: string) =>
  createHash("sha256")
    .update(`${userId} ${networkOf(ip)}`)
    .digest("base64url")
    .slice(0, 16);

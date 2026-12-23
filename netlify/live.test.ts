import {createHmac} from "node:crypto";
import {expect, test} from "vite-plus/test";
import {DEVICE, TTL_MS, channelOf, netOf, networkOf, tokenRequest} from "./live";

test("a token request for the user's channel, the listeners' to hear only, signed with the key's secret", () => {
  const request = tokenRequest("app.key:s3cret", channelOf("u1"), "u1:dev", 1700000000000, "n".repeat(32));
  expect(request).toMatchObject({
    keyName: "app.key",
    ttl: TTL_MS,
    capability: '{"account:u1":["publish","subscribe"],"listeners":["subscribe"]}',
    clientId: "u1:dev",
    timestamp: 1700000000000,
  });
  const text = `app.key\n${TTL_MS}\n${request.capability}\nu1:dev\n1700000000000\n${"n".repeat(32)}\n`;
  expect(request.mac).toBe(createHmac("sha256", "s3cret").update(text).digest("base64"));
  expect(JSON.stringify(request)).not.toContain("s3cret");
  // a guest's: the listeners' only
  expect(tokenRequest("app.key:s3cret", "", "g-1:dev").capability).toBe('{"listeners":["subscribe"]}');
});

test("a device's id: short, no separators of a channel or a query", () => {
  expect(DEVICE.test("b-4f2a9c")).toBe(true);
  expect(DEVICE.test("")).toBe(false);
  expect(DEVICE.test("a:b")).toBe(false);
  expect(DEVICE.test("x".repeat(41))).toBe(false);
});

test("a network: an IPv4 address itself, an IPv6 one's /64, however written", () => {
  expect(networkOf("82.135.81.209")).toBe("82.135.81.209");
  expect(networkOf("::ffff:82.135.81.209")).toBe("82.135.81.209");
  expect(networkOf("2001:a61:128a:1001:dea6:32ff:feb4:25d")).toBe("2001:a61:128a:1001");
  expect(networkOf("2001:0a61:128a:1001::1")).toBe("2001:a61:128a:1001");
  expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
  expect(networkOf("fe80::1%eth0")).toBe("fe80:0:0:0");
  expect(networkOf("nonsense")).toBe("");
  // two devices on one network, the same; another user's or another network, not
  const pi = netOf("u1", "2001:a61:128a:1001:dea6:32ff:feb4:25d");
  expect(netOf("u1", "2001:a61:128a:1001:b0ef:6913:c7ca:cbce")).toBe(pi);
  expect(netOf("u2", "2001:a61:128a:1001:b0ef:6913:c7ca:cbce")).not.toBe(pi);
  expect(netOf("u1", "2001:a61:128a:2002::5")).not.toBe(pi);
  expect(pi).not.toContain("2001");
});

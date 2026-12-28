import {createHmac} from "node:crypto";
import {expect, test} from "vite-plus/test";
import {DEVICE, TTL_MS, channelOf, tokenRequest} from "./live";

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

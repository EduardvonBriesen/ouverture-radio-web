// The visual test (e2e/visual.pw.ts): every view at a phone's, a computer's
// and a tall screen's size, against screenshots kept in e2e/. pnpm run
// test:visual; after a change to the page's look meant to be, pnpm run
// test:visual:update, and look at what changed before committing it. The
// screenshots are this Mac's: fonts render apart elsewhere.

import {defineConfig} from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.pw.ts", // not vp test's (*.test.ts)
  snapshotPathTemplate: "e2e/screenshots/{arg}{ext}",
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:5173",
    browserName: "chromium",
    deviceScaleFactor: 2,
    timezoneId: "Europe/Berlin",
    locale: "en-GB",
    contextOptions: {reducedMotion: "reduce"}, // the page at once, without the globe's intro
  },
  expect: {
    toHaveScreenshot: {
      animations: "disabled", // the red dot and the caret: not caught mid-blink
      stylePath: "e2e/visual.css",
    },
  },
  // the dev server: the one running, else started
  webServer: {command: "pnpm run dev", url: "http://localhost:5173", reuseExistingServer: true},
});

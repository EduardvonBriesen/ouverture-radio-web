// The page's look, every view, against the screenshots in e2e/screenshots/
// (playwright.config.ts): a change to the styles that moves a pixel shows.

import {expect, test, type Page} from "@playwright/test";

const SIZES = {
  phone: {width: 390, height: 844},
  desktop: {width: 1280, height: 800},
  tall: {width: 1440, height: 1100},
};

// two songs noted: one named, with a note long enough to wrap, one not
const NOTES = [
  {
    id: "n1",
    time: "2026-12-19T10:00:00Z",
    title: "Bonobo - Kerala",
    station: "Radio Raheem",
    heard: "Bonobo - Kerala",
    identified: "Bonobo - Kerala (Edit)",
    note: "a long note to see how it wraps across the width of the notes",
  },
  {
    id: "n2",
    time: "2025-06-01T08:30:00Z",
    title: "",
    station: "FIP",
    status: "unknown",
  },
];

/** The page at a view, the notes there, powered on; the mouse out of the way. */
async function open(page: Page, view: string) {
  await page.addInitScript(notes => {
    localStorage.setItem("radio-web-demo-notes", JSON.stringify(notes));
    localStorage.setItem("radio-web-handle-asked", "true"); // no handle asked first (config/Account.tsx HandleStart)
  }, NOTES);
  await page.goto(`/#${view}`);
  await page.click("text=POWER");
  await page.waitForSelector(".start", {state: "detached"});
  const {width, height} = page.viewportSize()!;
  await page.mouse.move(width - 2, height - 2);
}

for (const [size, viewport] of Object.entries(SIZES)) {
  test.describe(size, () => {
    test.use({viewport});
    const shot = (name: string) => `${size}-${name}.png`;

    for (const view of size === "phone" ? ["globe", "info", "notes", "config"] : ["info", "notes", "config"]) {
      test(view, async ({page}) => {
        await open(page, view);
        await expect(page).toHaveScreenshot(shot(view));
      });
    }

    test("start", async ({page}) => {
      await page.goto("/");
      await expect(page).toHaveScreenshot(shot("start"));
    });

    test("a station hovered: its row lit", async ({page}) => {
      await open(page, "info");
      await page.hover(".stations li:nth-child(3) .station");
      await expect(page).toHaveScreenshot(shot("hover-row"));
    });

    test("the account's fields empty: wrong, in red", async ({page}) => {
      await open(page, "config");
      await page.click('#config button:text-is("log in")'); // the fields
      await page.click('#config button[type=submit]:text-is("LOG IN")'); // not the handle's SAVE
      await expect(page.locator("#account-email")).toHaveAttribute("aria-invalid", "true");
      await expect(page).toHaveScreenshot(shot("config-errors"));
    });

    test("the notes searched", async ({page}) => {
      await open(page, "notes");
      await page.click("#notes-search");
      await page.keyboard.type("bon");
      await expect(page).toHaveScreenshot(shot("notes-search"));
    });
  });
}

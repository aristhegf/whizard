import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

/** The starter set, to look up who a pair of eyes belongs to. */
const PEOPLE = JSON.parse(
  readFileSync(new URL("../packages/content/src/whoseEyes/people.json", import.meta.url), "utf8"),
) as { eyes: string; countries?: string[] }[];

async function openGame(page: Page, game: string) {
  await page.goto("/games");
  await page
    .getByRole("button", { name: `Play ${game}` })
    .first()
    .click();
  await page.getByLabel("Choose a nickname").fill("Ada");
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

const countries = (page: Page) => page.getByRole("button", { name: /^Countries: / });

async function tick(page: Page, ...names: string[]) {
  await countries(page).click();
  const popUp = page.getByRole("dialog", { name: "Pick Countries" });
  for (const name of names) {
    await popUp.getByLabel("Search countries").fill(name);
    await popUp.getByRole("checkbox", { name, exact: true }).click();
  }
  await popUp.getByRole("button", { name: "Done" }).click();
  await expect(popUp).toHaveCount(0);
}

test("a room starts in the country picked in Settings, and its host can add more", async ({
  page,
}) => {
  await page.route("**/api/whose-eyes/categories", (route) =>
    route.fulfill({
      json: {
        categories: [
          { id: "football", name: "Football" },
          { id: "nigerian-politics", name: "Politics", countries: ["NG"] },
        ],
      },
    }),
  );
  await page.goto("/settings");
  await page.getByLabel("Country").selectOption({ label: "Canada" });

  await openGame(page, "Whose Eyes?");
  await openSettings(page);
  await expect(countries(page)).toHaveText("Canada");

  // Here Politics only has Nigerians, so it isn't offered until Nigeria is added.
  const politics = page
    .getByRole("dialog", { name: "Pick Categories" })
    .getByRole("checkbox", { name: "Politics" });
  await page.getByRole("button", { name: "Choose", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Football" })).toBeVisible();
  await expect(politics).toHaveCount(0);
  await page
    .getByRole("dialog", { name: "Pick Categories" })
    .getByRole("button", { name: "Close" })
    .click();

  await tick(page, "Nigeria");
  await expect(countries(page)).toHaveText("Canada + Nigeria");
  await page.getByRole("button", { name: "Choose", exact: true }).click();
  await expect(politics).toBeVisible();
});

test("a General room plays without anyone from one country", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whizard:country", "NG"));
  await openGame(page, "Whose Eyes?");
  await openSettings(page);
  await expect(countries(page)).toHaveText("Nigeria");
  await tick(page, "Nigeria");
  await expect(countries(page)).toHaveText("General");
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  const eyes = page.locator("img.eyes-strip");
  await expect(eyes).toBeVisible({ timeout: 12_000 });
  const src = (await eyes.getAttribute("src"))!;
  const person = PEOPLE.find((p) => src.endsWith(`/${p.eyes}`));
  expect(person, `no starter person has the eyes ${src}`).toBeTruthy();
  expect(person!.countries ?? ["general"]).toContain("general");
});

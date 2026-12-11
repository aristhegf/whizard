import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 150_000 });

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function openBluff(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Bluff Master" }).first().click();
  await joinAs(page, nickname);
}

const statements = (page: Page) =>
  page.getByRole("list", { name: "Statements" }).getByRole("button");

test("a solo Classic game: pick the lie, and the reveal explains all three", async ({ page }) => {
  await openBluff(page, "Ada");
  await openSettings(page);
  await chooseSetting(page, "Topic", "nigeria");
  await chooseSetting(page, "Rounds", "5");
  await chooseSetting(page, "Time to pick", "15");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText("Classic, Nigeria, 5 rounds, 15s to pick");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  for (let round = 1; round <= 5; round++) {
    await expect(page.locator(".play-count")).toContainText(`Round ${round} of 5`, {
      timeout: 15_000,
    });
    await expect(statements(page)).toHaveCount(3, { timeout: 15_000 });
    await expect(statements(page).first()).toBeEnabled();
    await statements(page).first().click();
    const answer = page.getByRole("list", { name: "The answer" });
    await expect(answer.locator(".bluff-statement.lie")).toHaveCount(1, { timeout: 8_000 });
    await expect(answer.locator(".bluff-note")).toHaveCount(3);
    await expect(page.locator(".bluff-source")).toContainText("Source:");
  }
  await expect(page.getByRole("heading", { name: "Bluff Master Results" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(".solo-score")).toContainText("/5");
});

test("Your Own: the bluffer writes, the others vote, and the reveal shows who picked what", async ({
  browser,
}) => {
  const pages: Page[] = [];
  const host = await newPlayer(browser);
  await openBluff(host, "Ada");
  pages.push(host);
  for (const name of ["Bola", "Chidi"]) {
    const page = await newPlayer(browser);
    await page.goto(host.url());
    await joinAs(page, name);
    pages.push(page);
  }
  await openSettings(host);
  await chooseSetting(host, "Game Mode", "own");
  await chooseSetting(host, "Time to pick", "15");
  await closeSheet(host);
  await expect(host.locator(".summary")).toContainText("Your Own, 1 turn each");
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  for (let round = 1; round <= 3; round++) {
    // Whoever's turn it is gets the form.
    let bluffer: Page | undefined;
    await expect
      .poll(
        async () => {
          for (const page of pages) {
            if (await page.getByRole("button", { name: "Send my bluff" }).isVisible()) {
              bluffer = page;
              return true;
            }
          }
          return false;
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const form = bluffer!;
    // An idea fills the first field; then the rest are typed.
    await form.getByRole("button", { name: "I've been to…" }).click();
    await form.getByLabel(/True thing #1/).fill(`I have been to Kano ${round}.`);
    await form.getByLabel(/True thing #2/).fill(`I can ride a bicycle ${round}.`);
    await form.getByLabel(/Your lie/).fill(`I once met the Queen ${round}.`);
    await form.getByRole("button", { name: "Send my bluff" }).click();
    await expect(form.locator(".bluff-tag")).toHaveText("Your lie", { timeout: 8_000 });

    for (const page of pages.filter((p) => p !== form)) {
      await expect(statements(page)).toHaveCount(3, { timeout: 8_000 });
      await statements(page).first().click();
    }
    for (const page of pages) {
      await expect(page.locator(".bluff-statements.revealed .mlt-stack .avatar")).toHaveCount(2, {
        timeout: 8_000,
      });
    }
  }
  for (const page of pages) {
    await expect(page.getByRole("heading", { name: "Bluff Master Results" })).toBeVisible({
      timeout: 20_000,
    });
    const rankings = page.getByRole("complementary", { name: "Final Rankings" });
    await expect(rankings.getByRole("listitem")).toHaveCount(3);
  }
});

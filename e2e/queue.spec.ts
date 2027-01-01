import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings, notSigningIn } from "./lobby";
import { createRoomFromMenu } from "./menu";

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

test("the host queues games, then plays again or goes on to the next", async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await newPlayer(browser);
  await host.goto("/");
  await createRoomFromMenu(host);
  await joinAs(host, "Ada");
  await openSettings(host);
  await chooseSetting(host, "Questions", "5");
  await closeSheet(host);
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  // Only the host queues games; there's nothing for a guest to see yet.
  await expect(guest.getByText("Waiting for the host")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Queue the next games" })).toHaveCount(0);

  await host.getByRole("button", { name: "Queue the next games" }).click();
  const sheet = host.getByRole("dialog", { name: "Up Next" });
  // Quick taps all count, in order.
  for (const game of ["Impostor", "Memory", "Word Rush"]) {
    const tile = sheet.getByRole("button", { name: `Add ${game}`, exact: true });
    await tile.scrollIntoViewIfNeeded();
    const before = await tile.boundingBox();
    await tile.click();
    // The list grows above the games, and the one just tapped stays under the finger.
    await expect(tile.locator(".queue-place")).toBeVisible();
    expect(Math.abs((await tile.boundingBox())!.y - before!.y)).toBeLessThan(4);
  }
  const queue = sheet.getByRole("list", { name: "Up next" }).getByRole("listitem");
  await expect(queue).toHaveText(["Impostor", "Memory", "Word Rush"]);
  await sheet.getByRole("button", { name: "Move Memory up" }).click();
  await sheet.getByRole("button", { name: "Remove Word Rush from the queue" }).click();
  await expect(queue).toHaveText(["Memory", "Impostor"]);
  await expect(guest.getByText("Up next: Memory and 1 more")).toBeVisible();
  await closeSheet(host);

  await host.getByRole("button", { name: /start game/i }).press("Enter");
  for (let i = 1; i <= 5; i++) {
    for (const page of [host, guest]) {
      await expect(page.locator(".progress")).toContainText(`${i} of 5`, { timeout: 10_000 });
      await page.locator("button.choice").first().click();
    }
  }

  // The results offer both, and the guest hears what's coming.
  await expect(guest.getByText("Up next: Memory.")).toBeVisible({ timeout: 10_000 });
  await expect(host.getByRole("button", { name: "Play Again" })).toBeVisible();
  // A double tap doesn't skip a game.
  await host.getByRole("button", { name: "Next: Memory" }).dblclick();
  for (const page of [host, guest]) {
    await notSigningIn(page);
    await expect(page.getByRole("heading", { name: "Memory" })).toBeVisible();
    await expect(page.getByText("Up next: Impostor")).toBeVisible();
  }
});

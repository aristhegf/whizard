import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings, notSigningIn } from "./lobby";
import { createRoomFromMenu } from "./menu";

async function newPage(browser: Browser, viewport?: { width: number; height: number }) {
  const context = await browser.newContext(viewport ? { viewport, isMobile: false } : {});
  return context.newPage();
}

const TV = { width: 1280, height: 720 };

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Players" }).getByRole("listitem").filter({ hasText: nickname }),
  ).toBeVisible();
}

test("a TV follows a room by its code without joining it", async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await newPage(browser);
  await host.goto("/");
  await createRoomFromMenu(host);
  await expect(host).toHaveURL(/\/r\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop()!;
  await joinAs(host, "Ada");

  const tv = await newPage(browser, TV);
  await tv.goto("/tv");
  await tv.getByLabel("Room code").fill("ZZZZZZ");
  await expect(tv.getByRole("alert")).toHaveText("No room with that code");
  // The last letter is enough to go there.
  await tv.getByLabel("Room code").fill(code.toLowerCase());
  await expect(tv).toHaveURL(new RegExp(`/tv/${code}$`));
  await expect(tv.getByText("1 player in")).toBeVisible();
  await expect(host.getByText("A TV is showing this room")).toBeVisible();

  const guest = await newPage(browser);
  await guest.goto(`/r/${code}`);
  await joinAs(guest, "Tolu");
  await expect(tv.getByText("2 players in")).toBeVisible();
  // The TV isn't a player on anybody's screen.
  await expect(host.getByRole("list", { name: "Players" }).getByRole("listitem")).toHaveCount(2);

  await openSettings(host);
  await chooseSetting(host, "Questions", "5");
  await closeSheet(host);
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  const board = tv.getByRole("region", { name: "Leaderboard" });
  await expect(tv.getByText("Question 1 of 5")).toBeVisible();
  await expect(board.getByRole("listitem")).toHaveCount(2);

  await expect(tv.locator(".tv-join")).toHaveText(`Join at ${code}`);

  // How the leaderboard looks is the TV's own choice, and it's remembered there.
  await tv.getByRole("button", { name: "Podium" }).click();
  await expect(board.getByRole("list", { name: "Top three" }).getByRole("listitem")).toHaveCount(2);
  await tv.getByRole("button", { name: "Cards" }).click();
  await expect(board.getByRole("listitem")).toHaveCount(2);
  await tv.reload();
  await expect(tv.getByRole("button", { name: "Cards" })).toHaveAttribute("aria-pressed", "true");

  for (let i = 1; i <= 5; i++) {
    for (const page of [host, guest]) {
      await expect(page.locator(".progress")).toContainText(`${i} of 5`, { timeout: 10_000 });
      const choice = page.locator("button.choice").first();
      await expect(choice).toBeEnabled();
      if (i === 2 && page === host) {
        // The race is on the TV; the question isn't.
        await expect(board.getByRole("listitem").filter({ hasText: "Ada" })).toContainText(
          "Question 2",
        );
        await expect(tv.getByText((await choice.innerText()).trim(), { exact: true })).toHaveCount(
          0,
        );
      }
      await choice.click();
    }
  }

  await expect(tv.getByLabel("Top three")).toBeVisible();
  await expect(tv.getByRole("heading", { name: "Overall tonight" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(tv.getByRole("list", { name: "Top three" }).getByRole("listitem")).toHaveCount(2);

  // The guest was the host all along, on another phone: the host adds their rows into one.
  await guest.close();
  await host.getByRole("button", { name: "Change Game" }).click();
  await notSigningIn(host);
  await host.getByRole("button", { name: "Host Options" }).click();
  await host.getByRole("button", { name: "Someone listed twice?" }).click();
  const sheet = host.getByRole("dialog", { name: "Same person?" });
  for (const row of await sheet.getByRole("checkbox").all()) await row.check();
  await sheet.getByRole("button", { name: /Combine into one with \d wins?/ }).click();
  await host.getByRole("button", { name: "Scores" }).click();
  const standings = host.getByRole("list", { name: "Squad standings tonight" });
  await expect(standings.getByRole("listitem")).toHaveCount(1);
  await closeSheet(host);
  await host.getByRole("button", { name: "Host Options" }).click();
  await expect(host.getByRole("button", { name: "Someone listed twice?" })).toBeDisabled();
  await expect(tv.getByRole("list", { name: "Top three" }).getByRole("listitem")).toHaveCount(1);

  // It can be pointed at another room at any time.
  await tv.getByRole("button", { name: "Switch room code" }).click();
  await expect(tv).toHaveURL(/\/tv$/);
  await expect(tv.getByLabel("Room code")).toBeVisible();
});

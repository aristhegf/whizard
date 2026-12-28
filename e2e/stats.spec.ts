import { expect, test, type Page } from "@playwright/test";
import { openMenu } from "./menu";

/** Reads "N playing now" or "N here now" from a page. Other tests run at the same time, so
 * counts are "at least". */
function hereNow(text: string): number {
  const match = /([\d,]+) (?:playing|here) now/.exec(text);
  return match ? Number(match[1]!.replace(/,/g, "")) : 0;
}

test("the home page shows who's playing now, once, beside the games", async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await first.goto("/");
  const picks = first.locator("section", {
    has: first.getByRole("heading", { name: "Pick a game" }),
  });
  const counter = picks.getByText(/playing now$/);
  await expect(counter).toHaveText(/^[\d,]+ playing now$/);
  await expect.poll(async () => hereNow(await counter.innerText())).toBeGreaterThanOrEqual(1);
  // The only count on the page: none in the top bar, and no visitor total.
  await expect(first.locator("header.topnav")).not.toContainText(/now|so far/);
  await expect(first.getByText(/so far/)).toHaveCount(0);

  // A second person arriving shows up for the first without a reload.
  const second = await (await browser.newContext()).newPage();
  await second.goto("/games");
  await expect
    .poll(async () => hereNow(await counter.innerText()), { timeout: 10_000 })
    .toBeGreaterThanOrEqual(2);

  // The Games screen keeps its own pill, with the visitors so far.
  await expect(second.locator(".live-count")).toHaveText(
    /^[\d,]+ visitors? so far[\d,]+ here now$/,
  );
});

test("the stats page shows what the community plays", async ({ page }) => {
  await page.goto("/stats");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The worldis playingWhizard");

  for (const label of [
    "Games played",
    "Players joined",
    "Game rooms created",
    "Questions played",
  ]) {
    await expect(page.locator(".total", { hasText: label }).locator("dd")).toHaveText(/^[\d,]+$/);
  }
  for (const heading of [
    "Most Played Games",
    "Most Popular Topics",
    "Whizard Around the World",
    "Currently Popular",
    "Top Players",
    "Ready to be part of the fun?",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  // Every game in the catalogue is out, so each one shows a count, not "Coming soon".
  const games = page.locator("section", {
    has: page.getByRole("heading", { name: "Most Played Games" }),
  });
  await expect(games.getByText("Quiz", { exact: true })).toBeVisible();
  await games.getByRole("button", { name: "View all" }).click();
  await expect(games.getByRole("listitem")).toHaveCount(23);
  for (const name of [
    "Memory",
    "How Well Do You Know Me?",
    "Impostor",
    "Most Likely To",
    "Mind Reader",
    "Emoji Decoder",
    "Say What?",
    "Whose Eyes?",
    "Bluff Master",
    "Higher or Lower",
    "Word Chain",
    "Category Clash",
    "Would You Rather",
    "Draw & Guess",
    "Predict Me",
    "Pattern / Sequences",
  ]) {
    await expect(games.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }
  await expect(games.getByText("Coming soon")).toHaveCount(0);
});

/** The site's numbers with this many people on the leaderboard: Player 1 first, one win apart. */
async function withLeaders(page: Page, count: number) {
  await page.route("**/api/community", (route) =>
    route.fulfill({
      json: {
        totals: { gamesPlayed: 0, playersJoined: 0, roomsCreated: 0, questionsPlayed: 0 },
        games: [],
        topics: [],
        countries: [],
        countriesTotal: 0,
        trending: [],
        leaderboard: Array.from({ length: count }, (_, i) => ({
          username: `player${i + 1}`,
          displayName: `Player ${i + 1}`,
          avatar: null,
          wins: count - i,
        })),
      },
    }),
  );
}

test("the menu's Leaderboard opens its own page, at the top, with everyone on it", async ({
  page,
}) => {
  await withLeaders(page, 20);
  await page.goto("/");
  await (await openMenu(page)).getByRole("link", { name: "Leaderboard" }).click();
  await expect(page).toHaveURL(/\/leaderboard$/);
  await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeInViewport();
  const podium = page.getByRole("list", { name: "Top three" }).getByRole("listitem");
  await expect(podium).toHaveCount(3);
  await expect(podium.first()).toContainText("Player 1");
  await expect(podium.first()).toContainText("20 wins");
  const rest = page.getByRole("list", { name: "Everyone else" }).getByRole("listitem");
  await expect(rest).toHaveCount(17);
  await expect(rest.last()).toContainText("Player 20");
  await expect(rest.last()).toContainText("1 win");
  await expect((await openMenu(page)).getByRole("link", { name: "Leaderboard" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("the stats page's Top Players links to the leaderboard", async ({ page }) => {
  await withLeaders(page, 2);
  await page.goto("/stats");
  await page.getByRole("link", { name: "View full leaderboard" }).click();
  await expect(page).toHaveURL(/\/leaderboard$/);
  await expect(page.getByText("Win a game with friends to join them.")).toBeVisible();
});

test("an empty leaderboard offers a room to win in", async ({ page }) => {
  await withLeaders(page, 0);
  await page.goto("/leaderboard");
  await expect(page.getByText(/No one’s here yet/)).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: "Create a Room" })).toBeVisible();
});

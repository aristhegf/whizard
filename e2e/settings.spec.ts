import { expect, test } from "@playwright/test";
import { bottomBar, createRoomFromMenu, openMe, openMenu } from "./menu";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 90_000 });

test("a guest can change sound and animations, and they're remembered", async ({ page }) => {
  await page.goto("/games");
  // Settings is in the side strip (and the avatar's menu), and opens the full page.
  const panel = await openMenu(page);
  await panel.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sign in or create an account/ })).toBeVisible();

  const sound = page.getByRole("switch", { name: "Sound" });
  const still = page.getByRole("switch", { name: "Reduce animations" });
  await expect(sound).toHaveAttribute("aria-checked", "true");
  await expect(still).toHaveAttribute("aria-checked", "false");

  await sound.click();
  await still.click();
  await expect(sound).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "");

  // In a room, the bar's Settings opens the short version over the game.
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await createRoomFromMenu(page);
  await expect(page).toHaveURL(/\/r\/[A-Z0-9]{6}$/);
  await page.getByLabel("Choose a nickname").fill("Ada");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(settings.getByRole("switch", { name: "Sound" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await settings.getByRole("switch", { name: "Reduce animations" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-reduce-motion");
});

test("on a device that reduces motion, turning Reduce animations off brings them back", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/games");
  // How long the dialog's switch takes to slide, as the styles have it now.
  const slide = (name: string) =>
    page
      .getByRole("switch", { name })
      .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  const panel = await openMenu(page);
  await panel.getByRole("link", { name: "Settings", exact: true }).click();
  const still = page.getByRole("switch", { name: "Reduce animations" });
  // It says what the device asked for, rather than off while everything is still.
  await expect(still).toHaveAttribute("aria-checked", "true");
  expect(await slide("Music")).toBe(0);

  await still.click();
  await expect(still).toHaveAttribute("aria-checked", "false");
  expect(await slide("Music")).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-reduce-motion");
});

test("the Games page has a row for each kind of game, and the strip picks a kind", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Guests land on the page that introduces Whizard; the games are one click away.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Games are better together");
  await page.getByRole("link", { name: "See all games" }).click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All games");

  // The top bar, the same on every page; everything else is in the strip down the left, with
  // the games and their kinds first.
  await expect(page.getByLabel("Room code")).toBeVisible();
  const panel = page.locator("#side-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: "Games", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // A section for each kind of game, each one row of game pictures; every game is in just one.
  for (const kind of ["Quiz", "Brain Games", "Puzzles", "Word & Skill", "Party & Social"]) {
    await expect(page.getByRole("heading", { level: 2, name: kind })).toBeVisible();
  }
  await expect(page.getByRole("list", { name: "Brain Games games" })).toContainText("Sudoku");
  await expect(page.getByRole("list", { name: "Puzzles games" }).getByRole("listitem")).toHaveCount(
    2,
  );
  await expect(page.getByRole("button", { name: "Play Sudoku" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Play Memory" })).toHaveCount(1);
  // In the Quiz section, the quiz's topics are the games.
  const quiz = page.getByRole("list", { name: "Quiz games" });
  await expect(quiz.getByRole("button", { name: "Play Bible quiz" })).toBeVisible();
  await expect(quiz.getByRole("button", { name: "Play History quiz" })).toBeAttached();
  // Quiz is the section, not a game of its own anywhere on the page.
  await expect(page.getByRole("button", { name: "Play Quiz", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Play Quiz", exact: true })).toHaveCount(0);
  // It has more than fit: with a finger on it, an arrow slides it along.
  await page.getByRole("heading", { level: 2, name: "Quiz" }).dispatchEvent("touchstart");
  await page.getByRole("button", { name: "More Quiz games" }).click();
  await expect.poll(() => quiz.evaluate((list) => list.scrollLeft)).toBeGreaterThan(100);
  // Every game in the catalogue is playable now.
  await expect(page.getByText("Soon", { exact: false })).toHaveCount(0);

  // The kinds of game, under Games in the strip, narrow it down, with a way back.
  await panel.getByRole("link", { name: "Couples" }).click();
  await expect(page).toHaveURL(/\/games\?kind=couples$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couples");
  const couples = page.getByRole("list", { name: "Couples" }).getByRole("listitem");
  await expect(couples).toHaveCount(2);
  await expect(couples.filter({ hasText: "How Well Do You Know Me?" })).toHaveCount(1);
  await page.getByRole("link", { name: "All games" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Couples" })).toBeVisible();

  // The menu under the avatar has Sign in and Settings.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByRole("group", { name: "Menu" });
  await expect(menu.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  // The pages about Whizard are in the strip, not along the bottom of the page.
  await expect(page.getByRole("navigation", { name: "Site" })).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "About" })).toBeVisible();
  await panel.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(panel.getByRole("link", { name: "Privacy" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // The button beside the logo hides the strip, and the page has the screen to itself; pressed
  // again, the strip comes back.
  await page.getByRole("button", { name: "Hide menu" }).click();
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Show menu" }).click();
  await expect(panel).toBeVisible();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test(`mobile Games page at ${viewport.width}x${viewport.height}: a row for each kind, and the strip picks a kind`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/games");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("All games");
    // Nothing runs off the side of the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await expect(
      page.getByRole("list", { name: "Quiz games" }).getByRole("listitem").first(),
    ).toBeVisible();

    // A row with more games than fit slides sideways; a finger on it shows the arrows.
    const skill = page.getByRole("list", { name: "Word & Skill games" });
    const more = page.getByRole("button", { name: "More Word & Skill games" });
    await expect(more).toHaveCSS("opacity", "0");
    await page.getByRole("heading", { level: 2, name: "Word & Skill" }).dispatchEvent("touchstart");
    await expect(more).toHaveCSS("opacity", "1");
    await more.click();
    await expect.poll(() => skill.evaluate((list) => list.scrollLeft)).toBeGreaterThan(100);
    await expect(page.getByRole("button", { name: "Previous Word & Skill games" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );

    // The menu beside the logo slides in with every kind of game.
    const panel = await openMenu(page);
    for (const kind of ["Quiz", "Brain Games", "Puzzles", "Word & Skill", "Party & Social"]) {
      await expect(panel.getByRole("link", { name: kind })).toBeVisible();
    }
    await expect(panel.getByRole("link", { name: "Couples" })).toBeAttached();

    // Picking one shows just its games, and closes the menu.
    await panel.getByRole("link", { name: "Brain Games" }).click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/kind=brain$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Brain Games");
    // Sudoku, Pattern / Sequences, Connections, Higher or Lower and Mind Reader.
    await expect(page.getByRole("list", { name: "Brain Games" }).getByRole("listitem")).toHaveCount(
      5,
    );
  });
}

test("a quiz topic in the Quiz section starts a quiz on it", async ({ page }) => {
  await page.goto("/games");
  await page
    .getByRole("list", { name: "Quiz games" })
    .getByRole("button", { name: "Play Bible quiz" })
    .click();
  await expect(page).toHaveURL(/\/r\/[A-Z0-9]{6}$/);
  await page.getByLabel("Choose a nickname").fill("Ada");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByText("Bible").first()).toBeVisible();
});

test("phones have a bar along the bottom, and the rest in the menu beside the logo", async ({
  page,
}) => {
  await page.goto("/games");
  // No strip of icons down the left on a phone: the page has the whole width.
  await expect(page.locator("#side-panel")).toBeHidden();
  const bar = bottomBar(page);
  await expect(bar.getByRole("link")).toHaveText(["Dashboard", "Games", "Sign in"]);
  await expect(bar.getByRole("link", { name: "Games" })).toHaveAttribute("aria-current", "page");

  // The menu has the rest, all named, but not what the bar has, nor Stats (that's for computers).
  const panel = await openMenu(page);
  await expect(page.getByRole("button", { name: "Close menu" })).toBeVisible();
  for (const name of ["Puzzles", "Leaderboard", "Pricing", "About", "Privacy"]) {
    await expect(panel.getByRole("link", { name })).toBeVisible();
  }
  await expect(panel.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Create a room" })).toBeVisible();
  for (const name of ["Stats", "Dashboard", "Sign in"]) {
    await expect(panel.getByRole("link", { name })).toHaveCount(0);
  }
  // A tap outside it closes it; so does Escape.
  await page.mouse.click(380, 400);
  await expect(panel).toBeHidden();
  await openMenu(page);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // Signed out, Dashboard asks to sign in first, and comes back after.
  await bar.getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(/\/account\?next=\/dashboard$/);
});

test("the study dashboard: what to do next, making banks locked on the free plan, topics open", async ({
  page,
}) => {
  await withPasskeys(page);
  await signUp(page, uniqueUsername(), "Ada");
  const bar = bottomBar(page);
  // Signed in, the last tab is the player's own face.
  await expect(bar.getByRole("button", { name: "Me" }).locator("img.avatar")).toBeVisible();
  await bar.getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Study dashboard");
  // Nothing made yet: the next thing to do is a quiz topic.
  await expect(page.getByRole("link", { name: "Pick a topic" })).toBeVisible();

  // Free plan: creating a custom quiz asks to subscribe, and goes nowhere else.
  await page.getByRole("button", { name: /Create a custom quiz/ }).click();
  const pro = page.getByRole("dialog", { name: "Create a custom quiz with Pro" });
  await expect(pro).toContainText("Subscribe to Pro to get access");
  await expect(page).toHaveURL(/\/dashboard$/);
  await pro.getByRole("button", { name: "Not now" }).click();
  await expect(pro).toBeHidden();
  await page.getByRole("button", { name: /Upload a question paper/ }).click();
  await page
    .getByRole("dialog", { name: "Upload a question paper with Pro" })
    .getByRole("link", { name: "Subscribe to Pro" })
    .click();
  await expect(page).toHaveURL(/\/pricing$/);

  // What's free stays open.
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "All topics" }).click();
  await expect(page).toHaveURL(/\/games\?kind=quiz$/);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Play Bible quiz" }).click();
  await expect(page).toHaveURL(/\/r\//);
});

test("signed-in players find their profile and friends in the menu", async ({ page }) => {
  await withPasskeys(page);
  await signUp(page, uniqueUsername(), "Ada");

  // On a phone the avatar is only in the bottom bar, with a menu of its own.
  await expect(page.getByRole("button", { name: /^Menu for/ })).toHaveCount(0);
  const me = await openMe(page);
  await me.getByRole("link", { name: "Study dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(me).toBeHidden();
  await openMe(page);
  await me.getByRole("link", { name: "My profile" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await (await openMenu(page)).getByRole("link", { name: "Friends" }).click();
  await expect(page).toHaveURL(/\/friends$/);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  // Signed in, the panel has the player's own pages.
  const panel = page.locator("#side-panel");
  await expect(panel.getByRole("link", { name: "My profile" })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Friends" })).toBeVisible();
  await page.getByRole("button", { name: "Menu for Ada" }).click();
  await page.getByRole("group", { name: "Menu" }).getByRole("link", { name: "My profile" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("link", { name: "Friend requests" })).toBeVisible();

  // Back on a phone, signing out is in the Me menu too.
  await page.setViewportSize({ width: 390, height: 844 });
  await (await openMe(page)).getByRole("button", { name: "Sign out" }).click();
  await expect(bottomBar(page).getByRole("link", { name: "Sign in" })).toBeVisible();
});

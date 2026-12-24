import { expect, test } from "@playwright/test";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

test("a signed-in player keeps favourite games and quiz topics across a reload", async ({
  page,
}) => {
  await withPasskeys(page);
  await signUp(page, uniqueUsername());

  await page.goto("/games");
  const sudoku = page.getByRole("button", { name: "Add Sudoku to favourites" }).first();
  await sudoku.click();
  await expect(
    page.getByRole("button", { name: "Remove Sudoku from favourites" }).first(),
  ).toHaveAttribute("aria-pressed", "true");

  const bible = page.getByRole("button", { name: "Add Bible to favourites" }).first();
  await bible.click();
  await expect(
    page.getByRole("button", { name: "Remove Bible from favourites" }).first(),
  ).toHaveAttribute("aria-pressed", "true");
  // Pressing the heart never starts the game.
  await expect(page).toHaveURL(/\/games$/);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Remove Sudoku from favourites" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove Bible from favourites" }).first(),
  ).toBeVisible();

  // And one comes off again.
  await page.getByRole("button", { name: "Remove Sudoku from favourites" }).first().click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Add Sudoku to favourites" }).first(),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Remove Bible from favourites" }).first(),
  ).toBeVisible();
});

test("a guest who presses a heart is asked to sign in", async ({ page }) => {
  await page.goto("/games");
  await page.getByRole("button", { name: "Add Sudoku to favourites" }).first().click();
  await expect(page.getByText("Sign in to save favourites")).toBeVisible();
  await expect(page).toHaveURL(/\/games$/);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page).toHaveURL(/\/account$/);
});

test("the Dashboard shows the player's favourites, playable and removable", async ({ page }) => {
  await withPasskeys(page);
  await signUp(page, uniqueUsername());

  await page.goto("/dashboard");
  await expect(page.getByText("Tap the heart on any game to keep it here.")).toBeVisible();

  await page.goto("/games");
  await page.getByRole("button", { name: "Add Sudoku to favourites" }).first().click();
  await page.getByRole("button", { name: "Add Bible to favourites" }).first().click();
  await expect(
    page.getByRole("button", { name: "Remove Bible from favourites" }).first(),
  ).toBeVisible();

  await page.goto("/dashboard");
  const row = page.getByRole("list", { name: "Your favourite games" });
  // Newest first.
  await expect(row.getByRole("button", { name: /^Play / })).toHaveText([/Bible/, /Sudoku/]);

  await row.getByRole("button", { name: "Remove Sudoku from favourites" }).click();
  await expect(row.getByRole("button", { name: "Play Sudoku" })).toHaveCount(0);

  await row.getByRole("button", { name: "Play Bible" }).click();
  await expect(page).toHaveURL(/\/r\//);
});

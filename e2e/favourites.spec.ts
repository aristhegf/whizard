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

test("the Games page opens with the player's favourites, playable and removable", async ({
  page,
}) => {
  await withPasskeys(page);
  await signUp(page, uniqueUsername());

  await page.goto("/games");
  const row = page.getByRole("list", { name: "Favourite games" });
  await expect(page.getByRole("button", { name: "Play Bible quiz" })).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Add Sudoku to favourites" }).first().click();
  await page.getByRole("button", { name: "Add Bible to favourites" }).first().click();

  // Newest first.
  await expect(row.getByRole("button", { name: /^Remove / })).toHaveCount(2);
  await expect(row.getByRole("listitem")).toContainText(["Bible", "Sudoku"]);

  await row.getByRole("button", { name: "Remove Sudoku from favourites" }).click();
  await expect(row.getByRole("listitem")).toHaveCount(1);

  await row.getByRole("button", { name: "Play Bible quiz" }).click();
  await expect(page).toHaveURL(/\/r\//);
});

import { expect, type Page } from "@playwright/test";

/**
 * The menu: on a computer, the strip of icons down the left, brought back if it was hidden; on a
 * phone, the menu the button beside the logo slides in.
 */
export async function openMenu(page: Page) {
  const panel = page.locator("#side-panel");
  const show = page.getByRole("button", { name: /^(Show|Open) menu$/ });
  await expect(show.or(panel).filter({ visible: true }).first()).toBeVisible();
  if (await show.isVisible()) await show.click();
  await expect(panel).toBeVisible();
  return panel;
}

/** The bar along the bottom of a phone's screen. */
export const bottomBar = (page: Page) => page.getByRole("navigation", { name: "Quick links" });

/** Opens a new room from the menu's "Create a room" (the strip on a computer, the slide-in menu on a phone). */
export async function createRoomFromMenu(page: Page) {
  const panel = await openMenu(page);
  await panel.getByRole("button", { name: "Create a room" }).click();
}

/** The signed-in player's own menu on a phone: the avatar at the end of the bottom bar. */
export async function openMe(page: Page) {
  await bottomBar(page).getByRole("button", { name: "Me" }).click();
  return page.getByRole("group", { name: "Me" });
}

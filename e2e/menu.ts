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

/** Opens a new room: a phone's Create in the bottom bar, or the strip's "Create a room". */
export async function createRoomFromMenu(page: Page) {
  const bar = bottomBar(page);
  const panel = page.locator("#side-panel");
  await expect(bar.or(panel).filter({ visible: true }).first()).toBeVisible();
  if (await bar.isVisible()) {
    await bar.getByRole("button", { name: "Create" }).click();
    return;
  }
  await panel.getByRole("button", { name: "Create a room" }).click();
}

/** The account menu: the avatar at the end of the top bar. */
export const accountMenu = (page: Page) => page.getByRole("button", { name: /^Menu( for |$)/ });

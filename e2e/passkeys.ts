import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

/** Gives the page a virtual authenticator that approves every passkey prompt. */
export async function withPasskeys(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

export const uniqueUsername = () => `ada_${Math.random().toString(36).slice(2, 10)}`;

export async function signUp(page: Page, username: string, name = "Ada") {
  await page.goto("/account");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel(/13 or older/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByText(`@${username}`)).toBeVisible();
}

/** Pro for this many people. */
export function grantPro(username: string, people = 50) {
  setPro(username, "grant", people);
}

export function revokePro(username: string) {
  setPro(username, "revoke");
}

function setPro(username: string, action: "grant" | "revoke", people = 50) {
  execFileSync("node", ["scripts/set-pro.mjs", username, action, String(people)], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });
}

/**
 * Signs up and makes the account Pro — making a bank of your own is Pro — then reloads so the
 * page knows.
 */
export async function signUpPro(page: Page, username: string, name = "Ada", people = 50) {
  await signUp(page, username, name);
  grantPro(username, people);
  await page.reload();
  await expect(page.getByText(`@${username}`)).toBeVisible();
}

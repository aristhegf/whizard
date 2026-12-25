import { expect, test, type Browser, type Page } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

async function join(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

/** Two players in a running game of Patterns, on their first question. */
async function startPatterns(host: Page, browser: Browser): Promise<Page> {
  await host.goto("/games");
  await host
    .getByRole("button", { name: /^Play Pattern/ })
    .first()
    .click();
  await join(host, "Ada");
  await expect(host.locator(".lobby")).toBeVisible();
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(host.url());
  await join(friend, "Tolu");
  await host.getByRole("button", { name: /start game/i }).press("Enter");
  await expect(host.locator("button.pat-choice")).toHaveCount(4, { timeout: 15_000 });
  await expect(friend.locator("button.pat-choice")).toHaveCount(4, { timeout: 15_000 });
  return friend;
}

test("a pick is judged at once, without waiting for the others", async ({ page, browser }) => {
  const friend = await startPatterns(page, browser);
  await page.locator("button.pat-choice").first().click();

  await expect(page.locator(".pick-verdict")).toHaveText(/Correct!|Wrong/, { timeout: 2000 });
  await expect(page.locator(".pat-choice.picked")).toHaveClass(/right|wrong/);
  await expect(page.locator(".pat-status")).toContainText("1 of 2 answered");
  // The friend is still choosing, and nothing on their screen says how it went.
  await expect(friend.locator("button.pat-choice:enabled")).toHaveCount(4);
  await expect(friend.locator(".pick-verdict")).toHaveCount(0);
});

test("a pick made on a connection that has died still counts", async ({ page, browser }) => {
  // Connections can be cut without either end hearing of it, as when a phone sleeps.
  const open: { cut: boolean }[] = [];
  await page.routeWebSocket(/\/api\/rooms\/.*\/ws/, (ws) => {
    const link = { cut: false };
    open.push(link);
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (!link.cut) server.send(message);
    });
    server.onMessage((message) => {
      if (!link.cut) ws.send(message);
    });
  });
  const friend = await startPatterns(page, browser);
  for (const link of open) link.cut = true;
  await page.locator("button.pat-choice").first().click();

  // It shows as pressed straight away, then says it's still on its way.
  await expect(page.locator(".pat-choice.picked")).toHaveCount(1, { timeout: 500 });
  await expect(page.getByText("Sending…")).toBeVisible();
  await expect(page.locator(".pick-verdict")).toHaveText(/Correct!|Wrong/, { timeout: 9000 });
  await expect(page.getByText("Sending…")).toHaveCount(0);
  await expect(friend.locator(".pat-status")).toContainText("1 of 2 answered");
  // The round goes on as usual from there.
  await friend.locator("button.pat-choice").first().click();
  await expect(page.locator(".pat-verdict")).toBeVisible();
});

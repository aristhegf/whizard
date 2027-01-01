import { expect, test, type Page, type Route } from "@playwright/test";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

// The browser tests can't reach Google, so these mock the few routes that would: whether Google
// sign-in is set up, the start of the round trip, and the linked account. The server's side of
// the flow (state, PKCE, the token exchange, linking by `sub`) is covered by google.test.ts.

test.describe.configure({ timeout: 90_000 });

const googleEnabled = (page: Page, enabled: boolean) =>
  page.route("**/api/auth/google", (route) => route.fulfill({ json: { enabled } }));

/** Stands in for Google: the start of the round trip lands straight back on `back`. */
async function fakeGoogle(page: Page, back: (start: URL) => string) {
  const starts: URL[] = [];
  await page.route("**/api/auth/google/start**", (route: Route) => {
    const start = new URL(route.request().url());
    starts.push(start);
    return route.fulfill({ status: 302, headers: { Location: back(start) } });
  });
  return starts;
}

test("the Google button is hidden until Google sign-in is set up", async ({ page }) => {
  await googleEnabled(page, false);
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
});

test("Continue with Google goes to Google and shows what came back", async ({ page }) => {
  await googleEnabled(page, true);
  const starts = await fakeGoogle(page, () => "/account?google_error=cancelled&next=%2Fdashboard");
  await page.goto("/account?next=/dashboard");
  await expect(page.getByText(/Use Google if it’s linked to your account/)).toBeVisible();
  await page.getByRole("button", { name: "Sign in with Google" }).click();

  await expect(page.getByText("Google sign-in was cancelled.")).toBeVisible();
  expect(starts).toHaveLength(1);
  expect(starts[0]!.searchParams.get("mode")).toBe("signin");
  expect(starts[0]!.searchParams.get("next")).toBe("/dashboard");
  expect(starts[0]!.searchParams.get("guest")).toBeTruthy();
  // The result is taken out of the address, so a reload doesn't show it again.
  await expect(page).toHaveURL(/\/account\?next=%2Fdashboard$/);
});

test("a passkey player links Google in settings, then unlinks it", async ({ page }) => {
  await withPasskeys(page);
  await googleEnabled(page, true);
  await signUp(page, uniqueUsername());

  // Right after a passkey sign-up, the profile suggests Google as a second way in.
  const nudge = page.getByRole("region", { name: "Add a second way in" });
  await expect(nudge).toBeVisible();
  await nudge.getByRole("button", { name: "Not now" }).click();
  await expect(nudge).toHaveCount(0);

  let linked: { email: string; linkedAt: number } | null = null;
  await page.route("**/api/me/google", (route) =>
    route.request().method() === "DELETE"
      ? ((linked = null), route.fulfill({ json: { ok: true } }))
      : route.fulfill({ json: { google: linked, enabled: true } }),
  );
  const starts = await fakeGoogle(page, (start) => {
    linked = { email: "ada@example.com", linkedAt: Date.now() };
    return `${start.searchParams.get("next") ?? "/account/settings"}?google=linked#sign-in`;
  });

  await page.goto("/account/settings");
  const signIn = page.getByRole("region", { name: "Sign-in" });
  // With one passkey and no Google, the passkey can't be removed.
  await expect(signIn.getByText("Passkey 1")).toBeVisible();
  await expect(signIn.getByRole("button", { name: "Remove" })).toHaveCount(0);

  await signIn.getByRole("button", { name: /^Link/ }).click();
  expect(starts[0]!.searchParams.get("mode")).toBe("link");
  await expect(page.getByText("Google account linked. You can sign in with it now.")).toBeVisible();
  const google = signIn.getByTestId("google-linked");
  await expect(google).toContainText("ada@example.com");
  // Google now signs them in too, so the passkey could go.
  await expect(signIn.getByRole("button", { name: "Remove" })).toBeVisible();

  await google.getByRole("button", { name: "Unlink" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlink" }).click();
  await expect(signIn.getByText("Link Google account")).toBeVisible();
  await expect(signIn.getByRole("button", { name: "Remove" })).toHaveCount(0);
});

test("a Google-only player can't unlink Google until they add a passkey", async ({ page }) => {
  await withPasskeys(page);
  await googleEnabled(page, true);
  await signUp(page, uniqueUsername());
  await page.route("**/api/me/passkeys", (route) => route.fulfill({ json: { passkeys: [] } }));
  await page.route("**/api/me/google", (route) =>
    route.fulfill({
      json: { google: { email: "ada@example.com", linkedAt: Date.now() }, enabled: true },
    }),
  );
  await page.goto("/account/settings");
  const google = page.getByRole("region", { name: "Sign-in" }).getByTestId("google-linked");
  await expect(google).toContainText("ada@example.com");
  await expect(google.getByRole("button", { name: "Unlink" })).toHaveCount(0);
  await expect(google).toContainText("Add a passkey to be able to unlink it.");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
});

test("a Google account nobody uses asks first, and joins the account they had", async ({
  page,
}) => {
  await withPasskeys(page);
  await googleEnabled(page, true);
  const username = uniqueUsername();
  await signUp(page, username);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Create a room" })).toBeVisible();
  await page.goto("/account");

  // The page reminds them how they signed in here last time.
  await expect(page.getByText(`you were @${username}, signed in with a passkey`)).toBeVisible();
  await page.route("**/api/auth/google/new", (route) =>
    route.fulfill({ json: { google: { email: "other@example.com" } } }),
  );
  let linked = 0;
  await page.route("**/api/auth/google/new/link", (route) => {
    linked++;
    return route.fulfill({ json: { linked: true } });
  });
  await fakeGoogle(page, () => "/account?google_new=1&next=%2Faccount");
  await page.getByRole("button", { name: "Sign in with Google" }).click();

  await expect(page.getByRole("heading", { name: "Have you used Whizard before?" })).toBeVisible();
  await expect(page.getByText("other@example.com")).toBeVisible();
  const wide = await page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll(".new-google *")].map(
        (e) => e.getBoundingClientRect().right,
      ),
    ),
  );
  expect(wide).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(page.getByText(`@${username}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create my account" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in with my passkey" }).click();
  await expect(page.getByText("Next time, this Google account works too.")).toBeVisible();
  await expect(page.locator(".profile-card")).toContainText(username);
  expect(linked).toBe(1);
});

test("someone new from Google gets a passkey too, or Google alone if that fails", async ({
  page,
}) => {
  await withPasskeys(page);
  await googleEnabled(page, true);
  const name = `Ada ${Math.random().toString(36).slice(2, 7)}`;
  await page.route("**/api/auth/google/new", (route) =>
    route.fulfill({ json: { google: { email: "new@example.com", name } } }),
  );
  let linked = 0;
  await page.route("**/api/auth/google/new/link", (route) => {
    linked++;
    return route.fulfill({ json: { linked: true } });
  });
  // The first try at a passkey fails.
  await page.route("**/api/auth/signup/verify", (route) => route.abort(), { times: 1 });
  await page.goto("/account?google_new=1");
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(
    page.getByRole("button", { name: "Create my account with Google only" }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.getByText("Welcome to Whizard!")).toBeVisible();
  await expect(page.locator(".profile-card")).toContainText(name);
  expect(linked).toBe(1);
});

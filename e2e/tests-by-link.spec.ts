import { expect, test, type Page } from "@playwright/test";
import { openMenu } from "./menu";
import { signUpPro, uniqueUsername, withPasskeys } from "./passkeys";

/** Makes a test from one of Whizard's topics and gives back its link. */
async function makeTest(page: Page, title: string, sees: string) {
  await (await openMenu(page)).getByRole("link", { name: "Tests", exact: true }).click();
  await page.getByRole("link", { name: "New test" }).click();
  await page.getByLabel("Name of the test").fill(title);
  await page.getByLabel("How many questions").fill("3");
  await page.getByRole("button", { name: sees, exact: true }).click();
  await page.getByRole("button", { name: "Get the link" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return page.url().replace("/tests/", "/t/");
}

test("a test by link: someone without an account takes it, and the organiser gets the score", async ({
  page,
  browser,
}) => {
  // Three people's browsers and several page loads: about 16 s here, and slower on CI.
  test.setTimeout(90_000);
  await withPasskeys(page);
  await signUpPro(page, uniqueUsername());
  const link = await makeTest(page, "Midterm", "Score and right answers");
  await expect(page.getByText("Nobody has started yet.")).toBeVisible();

  const student = await (await browser.newContext()).newPage();
  await student.goto(link);
  await expect(student.getByRole("heading", { level: 1, name: "Midterm" })).toBeVisible();
  await student.getByLabel("Your full name").fill("Ada Obi");
  await student.getByRole("button", { name: "Start the test" }).click();

  await expect(student.getByText("Question 1 of 3")).toBeVisible();
  await expect(student.getByRole("timer")).toBeVisible();
  const prompt = await student.getByRole("heading", { level: 1 }).textContent();
  const answers = student.getByRole("group", { name: "Answers" });
  const saved = student.waitForResponse(
    (r) => r.url().endsWith("/answers") && r.request().postData()!.includes("0"),
  );
  await answers.getByRole("button").first().click();
  await saved;

  // A reload comes back to the same question with the answer still picked.
  await student.reload();
  await expect(student.getByRole("heading", { level: 1 })).toHaveText(prompt!);
  await expect(answers.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");

  // Going to another window for a while is noticed.
  await student.evaluate(() => {
    document.hasFocus = () => false;
    window.dispatchEvent(new Event("blur"));
  });
  await student.waitForTimeout(3200);
  await student.evaluate(() => {
    document.hasFocus = () => true;
    window.dispatchEvent(new Event("focus"));
  });
  await expect(student.getByText(/^Left the page once, 3 s away/)).toBeVisible();

  await student.getByRole("button", { name: "Submit" }).click();
  await expect(student.getByText("2 questions still unanswered.")).toBeVisible();
  await student.getByRole("alertdialog").getByRole("button", { name: "Submit" }).click();
  await expect(student.getByText(/^[01] of 3$/)).toBeVisible();
  await expect(student.getByRole("list", { name: "Answers" }).getByRole("listitem")).toHaveCount(3);

  // The same name can't take it twice, even from another browser.
  const again = await (await browser.newContext()).newPage();
  await again.goto(link);
  await again.getByLabel("Your full name").fill("ada  obi");
  await again.getByRole("button", { name: "Start the test" }).click();
  await expect(again.getByRole("alert")).toBeVisible();

  // The organiser sees the score, each answer, and can download everything.
  await page.reload();
  await page.getByRole("button", { name: /Ada Obi.*Left the page once/ }).click();
  await expect(page.getByRole("list", { name: "Answers" }).getByRole("listitem")).toHaveCount(3);
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^whizard-results-.*\.csv$/);

  // Closed, the link says so.
  await page.getByRole("button", { name: "Close it now" }).click();
  await page.getByRole("button", { name: "Close it", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open it again" })).toBeVisible();
  await again.goto(link);
  await expect(again.getByText(/This test is closed/)).toBeVisible();
});

test("the page for schools and teams leads to giving a test", async ({ page }) => {
  await page.goto("/");
  await (await openMenu(page)).getByRole("link", { name: "Schools and teams" }).click();
  await expect(page).toHaveURL(/\/organisations$/);
  await page.getByRole("link", { name: "Give a test" }).click();
  await expect(page.getByRole("link", { name: "Sign in or create an account" })).toHaveAttribute(
    "href",
    "/account?next=%2Ftests%2Fnew",
  );
});

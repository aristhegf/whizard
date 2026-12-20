import { expect, test } from "@playwright/test";
import { revokePro, signUpPro, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 90_000 });

const KEYED_CSV = [
  "question,option1,option2,option3,option4,answer,explanation",
  'Which planet is known as the Red Planet?,Mars,Venus,Jupiter,Saturn,Mars,"Iron oxide dust makes Mars red.",',
  'Which gas do plants absorb?,Oxygen,Carbon dioxide,Nitrogen,Helium,B,"Photosynthesis takes in carbon dioxide.",',
  '"What is ""the largest ocean""?",Atlantic,Pacific,Indian,Arctic,Pacific,"It covers about a third of the planet.",',
].join("\n");

const UNKEYED_CSV = [
  "question,option1,option2,option3,option4,answer,explanation",
  "First pick?,Alpha,Beta,Gamma,Delta,,,",
  "Second pick?,Alpha,Beta,Gamma,Delta,,,",
].join("\n");

/** Creates a bank and leaves the page on its detail screen. */
async function makeBank(page: import("@playwright/test").Page, name: string) {
  await page.goto("/banks?new=1");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Create bank", exact: true }).click();
  await expect(page).toHaveURL(/\/banks\/b_[A-Za-z0-9_-]+$/);
  return /\/banks\/(b_[A-Za-z0-9_-]+)/.exec(page.url())![1]!;
}

/** The bank's ⋯ sheet, then its import. */
async function openImport(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Import questions" }).click();
  await expect(page.getByRole("heading", { name: /Import questions/, level: 1 })).toBeVisible();
}

/** Opens the bank's question at this place in the list and reads its correct answer. */
async function correctAnswerOf(page: import("@playwright/test").Page, prompt: RegExp) {
  await page.getByRole("link", { name: prompt }).click();
  const answer = await page.getByRole("textbox", { name: "Correct answer" }).inputValue();
  await page.getByRole("button", { name: "Cancel" }).click();
  return answer;
}

test("free accounts are prompted to upgrade when attempting document or CSV import", async ({
  page,
}) => {
  // A bank made while Pro, kept after Pro ran out.
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUpPro(page, username);
  const bankId = await makeBank(page, "Free Bank");
  revokePro(username);
  await page.reload();

  // The sheet's import carries the crown and shows the Pro prompt.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Import questions Pro" }).click();
  const pro = page.getByRole("dialog", { name: "Make your own quizzes with Pro" });
  await expect(pro).toBeVisible();
  await expect(pro.getByRole("link", { name: "Subscribe to Pro" })).toBeVisible();

  // Picking a file on the import page, reached by its address, does the same.
  await page.goto(`/banks/${bankId}?view=import`);
  await page.locator('input[type="file"]').setInputFiles({
    name: "questions.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(KEYED_CSV),
  });
  await expect(pro).toBeVisible();
});

test("imports a keyed CSV, exports it, and re-imports the answers intact", async ({ page }) => {
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUpPro(page, username);
  await page.reload();
  const bankId = await makeBank(page, "CSV round trip");

  // Stage the file; every row has its own answer key.
  await openImport(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "questions.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(KEYED_CSV),
  });
  await expect(page.getByTestId("import-counts")).toContainText(
    "3 rows · 3 ready · 3 from your answer key · 0 from the AI · 0 need review",
  );

  // Confirm, and the questions land in the bank.
  await page.getByRole("button", { name: "Add 3 questions to the bank", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add 3 questions" }).click();
  await expect(page.getByText("3 questions")).toBeVisible();
  expect(await correctAnswerOf(page, /Red Planet/)).toBe("Mars");
  expect(await correctAnswerOf(page, /plants absorb/)).toBe("Carbon dioxide");
  expect(await correctAnswerOf(page, /largest ocean/)).toBe("Pacific");

  // Export comes back as a CSV with the right shape and the answers spelled out.
  const exported = await page.request.get(`/api/banks/${bankId}/export`);
  expect(exported.status()).toBe(200);
  expect(exported.headers()["content-type"]).toContain("text/csv");
  const csv = await exported.text();
  expect(csv.split("\n")[0]).toBe(
    "question,option1,option2,option3,option4,answer,explanation,reference",
  );
  expect(csv).toContain('"What is ""the largest ocean""?"');

  // The exported file imports into a fresh bank with every answer intact.
  const secondId = await makeBank(page, "CSV round trip, again");
  await openImport(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "exported.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByTestId("import-counts")).toContainText(
    "3 rows · 3 ready · 3 from your answer key · 0 from the AI · 0 need review",
  );
  await page.getByRole("button", { name: "Add 3 questions to the bank", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add 3 questions" }).click();
  await expect(page.getByText("3 questions")).toBeVisible();
  expect(await correctAnswerOf(page, /Red Planet/)).toBe("Mars");
  expect(await correctAnswerOf(page, /plants absorb/)).toBe("Carbon dioxide");
  expect(await correctAnswerOf(page, /largest ocean/)).toBe("Pacific");

  // Clean up after itself.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete bank" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete bank" }).click();
  await expect(page).toHaveURL(/\/banks$/);
  void secondId;
});

test("answers key-less rows by hand when the AI isn’t configured", async ({ page }) => {
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUpPro(page, username);
  await page.reload();
  await makeBank(page, "CSV by hand");

  await openImport(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "unkeyed.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(UNKEYED_CSV),
  });

  // Nothing is ready; the server's lack of an AI key is said plainly, not hidden.
  await expect(page.getByTestId("import-counts")).toContainText(
    "2 rows · 0 ready · 0 from your answer key · 0 from the AI · 2 need review",
  );
  await expect(
    page.getByText(
      "AI answers aren’t set up on this server yet. Give every question an answer yourself.",
    ),
  ).toBeVisible();

  // Tick both rows and set them to the same answer in one move.
  const ticks = page.getByRole("list").getByRole("checkbox");
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  await page.getByLabel("Answer for the rows you tick").selectOption("0");
  await page.getByRole("button", { name: "Set 2 rows to that answer", exact: true }).click();

  await expect(page.getByTestId("import-counts")).toContainText(
    "2 rows · 2 ready · 0 from your answer key · 0 from the AI · 0 need review",
  );
  await page.getByRole("button", { name: "Add 2 questions to the bank", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add 2 questions" }).click();
  await expect(page.getByText("2 questions")).toBeVisible();
  expect(await correctAnswerOf(page, /First pick/)).toBe("Alpha");
  expect(await correctAnswerOf(page, /Second pick/)).toBe("Alpha");
});

test("imports questions from a document with answer keys", async ({ page }) => {
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUpPro(page, username);
  await page.reload();
  await makeBank(page, "Doc Import Bank");

  await openImport(page);
  const docText = [
    "1. What is the speed of sound in dry air at 20°C?",
    "A. 343 m/s",
    "B. 1500 m/s",
    "C. 3000 m/s",
    "D. 300,000 km/s",
    "Answer: A",
    "Explanation: Sound travels at about 343 metres per second in air at 20 degrees Celsius.",
    "",
    "2. Which gas is most abundant in Earth's atmosphere?",
    "A. Oxygen",
    "B. Nitrogen",
    "C. Carbon dioxide",
    "D. Argon",
    "Ans: B",
    "Explanation: Nitrogen makes up about 78% of Earth's atmosphere.",
  ].join("\n");

  await page.locator('input[type="file"]').setInputFiles({
    name: "sample-questions.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(docText),
  });

  await expect(page.getByTestId("import-counts")).toContainText(
    "2 rows · 2 ready · 2 from your answer key · 0 from the AI · 0 need review",
  );

  await page.getByRole("button", { name: "Add 2 questions to the bank", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add 2 questions" }).click();
  await expect(page.getByText("2 questions")).toBeVisible();
  expect(await correctAnswerOf(page, /speed of sound/)).toBe("343 m/s");
  expect(await correctAnswerOf(page, /most abundant/)).toBe("Nitrogen");
});

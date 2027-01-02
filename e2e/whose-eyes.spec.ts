import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 150_000 });

/** The starter set, so a test can look up who a pair of eyes belongs to, as a player can't. */
const PEOPLE = JSON.parse(
  readFileSync(new URL("../packages/content/src/whoseEyes/people.json", import.meta.url), "utf8"),
) as { name: string; answers: string[]; eyes: string; photo: string }[];

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

/** Opens a room as a host in Nigeria, whom the starter set has the most people for. */
async function openWhoseEyes(page: Page, nickname: string) {
  await page.addInitScript(() => localStorage.setItem("whizard:country", "NG"));
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Whose Eyes?" }).first().click();
  await joinAs(page, nickname);
}

/** Categories' Choose, which opens the pop-up: ticks these and confirms. */
async function pickCategories(page: Page, ...names: string[]) {
  await page.getByRole("button", { name: "Choose", exact: true }).click();
  const popUp = page.getByRole("dialog", { name: "Pick Categories" });
  for (const name of names) await popUp.getByRole("checkbox", { name }).click();
  await popUp.getByRole("button", { name: /^Play/ }).click();
  await expect(popUp).toHaveCount(0);
}

const eyes = (page: Page) => page.locator("img.eyes-strip");

/** Who the eyes on screen belong to, from the starter set. */
async function whoIsShown(page: Page) {
  await expect(eyes(page)).toBeVisible({ timeout: 12_000 });
  const src = (await eyes(page).getAttribute("src"))!;
  const person = PEOPLE.find((p) => src.endsWith(`/${p.eyes}`));
  expect(person, `no starter person has the eyes ${src}`).toBeTruthy();
  return person!;
}

async function guess(page: Page, text: string) {
  await page.getByLabel("Who is it?").fill(text);
  await page.getByLabel("Who is it?").press("Enter");
}

test("the photographers are credited on a page of their own", async ({ page }) => {
  await page.goto("/privacy");
  await page.getByRole("link", { name: "photo credits page" }).click();
  await expect(page.getByRole("heading", { name: "Photo credits" })).toBeVisible();
  const asake = page.getByRole("listitem").filter({ hasText: "Asake" });
  await expect(asake).toContainText("by Mensah Memories, CC BY 3.0");
});

test("solo Classic: wrong names are struck off, the right one scores, and the reveal names them", async ({
  page,
}) => {
  await openWhoseEyes(page, "Ada");
  await openSettings(page);
  await pickCategories(page, "Movies & TV");
  await chooseSetting(page, "Difficulty", "easy");
  await chooseSetting(page, "Rounds", "5");
  await chooseSetting(page, "Time limit", "20");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText(
    "Movies & TV, Easy, Classic, 5 rounds, 20s each",
  );
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.getByText("Whose eyes?")).toBeVisible();
  const first = await whoIsShown(page);
  // Before the reveal, nothing on the page gives the name or the whole photo away.
  await expect(page.locator("body")).not.toContainText(first.name);
  await expect(page.locator(`img[src$="${first.photo}"]`)).toHaveCount(0);

  await guess(page, "Not Anyone Famous");
  await expect(page.getByLabel("Your wrong names")).toContainText("Not Anyone Famous");
  await expect(page.getByLabel("2 of 3 tries left")).toBeVisible();

  // Typed in lower case without spaces, it still counts.
  await guess(page, first.answers.at(-1)!.toLowerCase().replace(/\s+/g, ""));
  // Alone, the round ends as soon as you have it: the whole photo and the name, no credit.
  const card = page.locator(".eyes-photo-card");
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(card.locator(".eyes-name")).toHaveText(first.name);
  await expect(card.locator(`img[src$="${first.photo}"]`)).toBeVisible();
  await expect(card).not.toContainText("Photo:");
  await expect(page.locator(".play-verdict.good")).toBeVisible();
  // It counts down to the next round by itself, or goes straight on when skipped.
  const skip = page.getByRole("button", { name: /^Skip/ });
  await expect(skip).toContainText(/[1-6]/);
  await skip.click();
  await expect(page.getByText("Round 2 of 5")).toBeVisible({ timeout: 2_000 });

  // The rest of the rounds, then the results.
  for (let round = 2; round <= 5; round++) {
    await expect(page.getByText(`Round ${round} of 5`)).toBeVisible({ timeout: 12_000 });
    const person = await whoIsShown(page);
    await guess(page, person.name);
    await expect(page.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  }
  await expect(page.getByRole("heading", { name: "Whose Eyes? Results" })).toBeVisible({
    timeout: 12_000,
  });
  await expect(page.locator(".board .pts").first()).not.toHaveText("0");
});

test("Speed with two: the first right name takes the round and ends it", async ({ browser }) => {
  const ada = await newPlayer(browser);
  await openWhoseEyes(ada, "Ada");
  await openSettings(ada);
  await pickCategories(ada, "Music");
  await chooseSetting(ada, "Scoring", "speed");
  await chooseSetting(ada, "Rounds", "5");
  await closeSheet(ada);
  await expect(ada.locator(".summary")).toContainText("Music, Auto, Speed, 5 rounds");

  const tolu = await newPlayer(browser);
  await tolu.goto(ada.url());
  await joinAs(tolu, "Tolu");
  await ada.getByRole("button", { name: /start game/i }).press("Enter");

  // Both see the same eyes.
  const person = await whoIsShown(ada);
  expect((await whoIsShown(tolu)).name).toBe(person.name);

  await guess(ada, "Somebody Else Entirely");
  await guess(tolu, person.name);

  // Tolu was first: the round ends for both at once.
  await expect(tolu.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  await expect(ada.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  await expect(tolu.locator(".play-verdict.good")).toContainText("First!");
  await expect(ada.locator(".play-verdict")).toContainText("Tolu got it first");
  await expect(ada.getByLabel("Who got it")).toContainText("Tolu");
});

test("every category plays unless the host picks some in the pop-up, and one difficulty goes for them all", async ({
  page,
}) => {
  await openWhoseEyes(page, "Ada");
  await expect(page.locator(".summary")).toContainText("All categories, Auto, Classic, 10 rounds");
  await openSettings(page);
  const all = page.getByRole("button", { name: "All", exact: true });
  await expect(all).toHaveAttribute("aria-pressed", "true");

  // Closed without confirming, nothing changes.
  await page.getByRole("button", { name: "Choose", exact: true }).click();
  const popUp = page.getByRole("dialog", { name: "Pick Categories" });
  await expect(popUp.getByRole("button", { name: "Pick at least one" })).toBeDisabled();
  await expect(popUp).not.toContainText(/\d/);
  await popUp.getByRole("checkbox", { name: "Football" }).click();
  await popUp.getByRole("button", { name: "Close" }).click();
  await expect(popUp).toHaveCount(0);
  await expect(all).toHaveAttribute("aria-pressed", "true");

  await pickCategories(page, "Football", "Movies & TV");
  await expect(page.locator(".eyes-picked")).toHaveText("Movies & TV, Football");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await chooseSetting(page, "Difficulty", "insane");
  await expect(page.locator(".eyes-picked")).toHaveText("Movies & TV, Football");
  await expect(page.locator(".summary")).toContainText("Movies & TV and Football, Insane");
  await all.click();
  await expect(page.locator(".eyes-picked")).toHaveCount(0);
});

test("a player can keep the answers for the end in their own settings, during the game", async ({
  page,
}) => {
  await openWhoseEyes(page, "Ada");
  await openSettings(page);
  await pickCategories(page, "Movies & TV");
  await chooseSetting(page, "Rounds", "5");
  // The room has no say in it.
  await expect(page.getByText("Show answers")).toHaveCount(0);
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  const answers = settings.getByRole("group", { name: "Show answers" });
  await expect(answers.getByRole("button", { name: "After each round" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await answers.getByRole("button", { name: "At the end" }).click();
  await settings.getByRole("button", { name: "Done" }).click();

  const named: string[] = [];
  for (let round = 1; round <= 5; round++) {
    await expect(page.getByText(`Round ${round} of 5`)).toBeVisible({ timeout: 12_000 });
    const person = await whoIsShown(page);
    named.push(person.name);
    await guess(page, person.name);
    // How it went, but not who it was: no name, no photo.
    await expect(page.getByText("Who it was comes at the end.")).toBeVisible({ timeout: 8_000 });
    await expect(page.locator(".eyes-photo-card")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(person.name);
  }
  await expect(page.getByRole("heading", { name: "Whose Eyes? Results" })).toBeVisible({
    timeout: 12_000,
  });
  const faces = page.locator(".eyes-recap-grid li");
  await expect(faces).toHaveCount(5);
  for (const name of named) await expect(page.locator(".eyes-recap")).toContainText(name);
  await expect(page.locator(".eyes-recap-grid li.got")).toHaveCount(5);
});

test("an admin adds a famous person from a photo, and takes them out again", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUp(page, username);
  execFileSync("node", ["scripts/set-admin.mjs", username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });

  await page.goto("/admin/whose-eyes");
  await expect(page.getByRole("heading", { name: "Add a person" })).toBeVisible();
  // Starter people are listed but can't be removed here.
  await expect(page.locator(".eyes-admin-row .status-pill").first()).toHaveText("Starter");

  // Football, so the games above, on other topics, never draw this test's person.
  await page.getByRole("combobox", { name: "Category" }).selectOption("football");
  const frame = page.locator(".eyes-crop-frame");
  const eyesBox = page.locator(".eyes-crop-box");
  /** The box's middle, as a share of the photo across and down. */
  const boxMiddle = async () => {
    const [f, b] = [(await frame.boundingBox())!, (await eyesBox.boundingBox())!];
    return { x: (b.x + b.width / 2 - f.x) / f.width, y: (b.y + b.height / 2 - f.y) / f.height };
  };

  // A real face: the box goes onto the eyes by itself, with no button to press.
  await page
    .locator('input[type="file"]')
    .setInputFiles("apps/web/public/art/whose-eyes/504e343b858419c1.webp");
  await expect(frame).toHaveAttribute("data-eyes", "eyes", { timeout: 30_000 });
  await page.waitForTimeout(400); // the box glides there
  const found = await boxMiddle();
  expect(found.x).toBeGreaterThan(0.3);
  expect(found.x).toBeLessThan(0.7);
  expect(found.y).toBeGreaterThan(0.2);
  expect(found.y).toBeLessThan(0.55);
  // Scrolling over it resizes it.
  const before = (await eyesBox.boundingBox())!.width;
  const eb = (await eyesBox.boundingBox())!;
  await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await eyesBox.boundingBox())!.width).toBeGreaterThan(before);

  // So does the slider beside it, as tall as the photo: up for smaller, down for bigger.
  const slider = page.getByRole("slider", { name: "Size of the eyes box" });
  const pull = slider.locator(".zip-pull");
  const size = async () => Number(await slider.getAttribute("aria-valuenow"));
  const eyesWidth = async () => (await eyesBox.boundingBox())!.width;
  await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
  expect((await slider.boundingBox())!.height).toBeCloseTo((await frame.boundingBox())!.height, 0);
  const dragPull = async (dy: number) => {
    const p = (await pull.boundingBox())!;
    const [x, y] = [p.x + p.width / 2, p.y + p.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await dragPull(-1000);
  expect(await size()).toBe(0);
  await expect
    .poll(async () => (await eyesWidth()) / (await frame.boundingBox())!.width)
    .toBeLessThan(0.05);
  // Tiny as it is, it can still be dragged from close by.
  const tiny = (await eyesBox.boundingBox())!;
  await page.mouse.move(tiny.x + 12, tiny.y + 12);
  await page.mouse.down();
  await page.mouse.move(tiny.x + 42, tiny.y + 12, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await eyesBox.boundingBox())!.x).toBeGreaterThan(tiny.x + 20);
  await dragPull(120);
  const larger = await size();
  expect(larger).toBeGreaterThan(20);
  // The wheel on the photo moves the slider too.
  const now = (await eyesBox.boundingBox())!;
  await page.mouse.move(now.x + now.width / 2, now.y + now.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(size).toBeLessThan(larger);

  // The 4:5 photo shown after the round is framed around the eyes, and can be dragged on its own.
  const photoBox = page.locator(".eyes-crop-photo");
  // The whole cropper in view, so the pointer can reach every part of it.
  await frame.evaluate((el) => el.scrollIntoView({ block: "start" }));
  const pb = (await photoBox.boundingBox())!;
  expect(pb.width / pb.height).toBeCloseTo(4 / 5, 1);
  // The photo isn't stretched: the area keeps the picture's own shape (640 by 800).
  const fb = (await frame.boundingBox())!;
  expect(fb.width / fb.height).toBeCloseTo(640 / 800, 1);
  // This photo is 4:5 already, so the frame fills it: scroll over the frame to shrink it first.
  await page.mouse.move(pb.x + pb.width / 2, pb.y + 20);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await photoBox.boundingBox())!.width).toBeLessThan(pb.width);
  await page.waitForTimeout(400); // the frame glides to its new size
  const small = (await photoBox.boundingBox())!;
  const eyesBefore = (await eyesBox.boundingBox())!;
  // Hold it below the eyes (inside the frame, clear of the eyes and the corner) and drag it down.
  const [hx, hy] = [small.x + 12, small.y + small.height - 12];
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx, hy + 30, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await photoBox.boundingBox())!.y).toBeGreaterThan(small.y);
  // The eyes stay where they were.
  expect((await eyesBox.boundingBox())!.y).toBeCloseTo(eyesBefore.y, 0);

  // No face to find: the box stays on its guess, ready to drag.
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/photo.jpg");
  await expect(frame).toHaveAttribute("data-eyes", "guess", { timeout: 30_000 });
  const box = (await frame.boundingBox())!;
  const start = await boxMiddle();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.38);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height * 0.45, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await boxMiddle()).x).toBeGreaterThan(start.x);

  const name = `Test Star ${username.slice(-6)}`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Other names that count").fill("Testy, The Star");
  // There's nothing to fill in about the photo's credit.
  await expect(page.getByLabel("Photo by")).toHaveCount(0);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("status")).toContainText(`${name} added`);

  await page.getByRole("button", { name: /^Football/ }).click();
  const row = page.locator(".eyes-admin-row", { hasText: name });
  await expect(row).toContainText("Testy, The Star");
  // The strip the server serves is the cropped picture, under a key that isn't the person's.
  const src = (await row.locator("img").getAttribute("src"))!;
  expect(src).toMatch(/^\/api\/whose-eyes\/pictures\/[0-9a-f]{32}$/);
  const picture = await page.request.get(src);
  expect(picture.ok()).toBe(true);
  expect(picture.headers()["content-type"]).toMatch(/^image\/(webp|jpeg)$/);

  // General and a country can both be ticked, for someone known everywhere; the last one left
  // ticked can go too, which leaves them General.
  const place = row.getByRole("button", { name: `Countries of ${name}` });
  await expect(place).toHaveText("General");
  const tickPlaces = async (...places: string[]) => {
    await place.click();
    const popUp = page.getByRole("dialog");
    for (const at of places) await popUp.getByRole("checkbox", { name: at, exact: true }).click();
    await popUp.getByRole("button", { name: "Done" }).click();
    await expect(popUp).toHaveCount(0);
  };
  await tickPlaces("United States");
  await expect(place).toHaveText("United States + General");
  await tickPlaces("General");
  await expect(place).toHaveText("United States");
  await tickPlaces("United States");
  await expect(place).toHaveText("General");

  // The list runs A to Z, starter set and uploads together.
  const names = await page.locator(".eyes-admin-row .eyes-person-name strong").allTextContents();
  expect(names).toEqual(
    [...names].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" })),
  );

  // Adding them again, by name, adds the photo to them rather than refusing or doubling them.
  await page.getByRole("combobox", { name: "Category" }).selectOption("football");
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/photo.jpg");
  await expect(frame).toHaveAttribute("data-eyes", "guess", { timeout: 30_000 });
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("status")).toContainText(`${name} was already in`);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(row).toContainText("2 photos");
  await expect(page.locator(".eyes-admin-row", { hasText: name })).toHaveCount(1);

  // Their other names can be changed, there and then.
  const others = page.locator(".eyes-names-edit").getByLabel("Other names that count");
  await expect(others).toHaveValue("Testy, The Star");
  await others.fill("Testy, The Star, Mr Test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Names saved.")).toBeVisible();
  await expect(row).toContainText("Mr Test");

  // They can be moved to another category, photos and all, and back.
  const category = `Moves ${username.slice(-6)}`;
  await page.getByRole("button", { name: "New person" }).click();
  await page.getByRole("button", { name: "New category" }).click();
  await page.getByLabel("New category’s name").fill(category);
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: /^Football/ }).click();
  const moveTo = async (to: string) => {
    await row.getByRole("button", { name: `Add photos of ${name}` }).click();
    await page.getByRole("combobox", { name: "Category" }).selectOption({ label: to });
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await expect(page.getByText(`Moved to ${to}, with all their photos.`)).toBeVisible();
    await expect(row).toContainText("2 photos");
  };
  await moveTo(category);
  await expect(page.getByRole("button", { name: `${category} · 1` })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await moveTo("Football");
  await page.getByRole("button", { name: `${category} · 0` }).click();
  await page.getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByRole("button", { name: `${category} · 0` })).toHaveCount(0);
  await page.getByRole("button", { name: /^Football/ }).click();

  await row.getByRole("button", { name: `Remove ${name}` }).click();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator(".eyes-admin-row", { hasText: name })).toHaveCount(0);
  expect((await page.request.get(src)).status()).toBe(404);

  // More photos of someone already in: press their name, add a photo, and it's counted.
  const osimhen = page.locator(".eyes-admin-row", { hasText: "Victor Osimhen" });
  await osimhen.getByRole("button", { name: "Add photos of Victor Osimhen" }).click();
  await expect(page.getByRole("heading", { name: "Victor Osimhen", exact: true })).toBeVisible();
  // Only the photo to pick: no names to fill in. A starter's first photo can be resized too.
  await page.getByRole("button", { name: "Resize Victor Osimhen’s first photo" }).click();
  await expect(page.getByRole("dialog", { name: "Resize photo" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  await page
    .locator('input[type="file"]')
    .setInputFiles("apps/web/public/art/whose-eyes/504e343b858419c1.webp");
  await expect(page.locator(".eyes-crop-frame")).toHaveAttribute("data-eyes", "eyes", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Add photo", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Photo added");
  const photos = page.getByRole("list", { name: "Victor Osimhen’s photos" }).locator("li");
  await expect(photos).toHaveCount(2);
  await expect(osimhen).toContainText("2 photos");

  // And out again.
  await page.getByRole("button", { name: "Remove photo 2" }).click();
  await page
    .getByRole("list", { name: "Victor Osimhen’s photos" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(photos).toHaveCount(1);
  await expect(osimhen).toContainText("1 photo");
  await page.getByRole("button", { name: "New person" }).click();
  await expect(page.getByRole("heading", { name: "Add a person" })).toBeVisible();
});

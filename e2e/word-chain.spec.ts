import { expect, test, type Browser, type Page } from "@playwright/test";

test.describe.configure({ timeout: 120_000 });

/** Real words for each starting letter, enough that a short test never needs a repeat. */
const WORDS: Record<string, string[]> = {
  a: ["apple", "anchor", "artist"],
  b: ["basket", "button", "banana"],
  c: ["candle", "carpet", "circle"],
  d: ["dragon", "dinner", "doctor"],
  e: ["engine", "eagle", "elbow"],
  f: ["forest", "finger", "flower"],
  g: ["garden", "guitar", "giant"],
  h: ["hammer", "honey", "helmet"],
  i: ["island", "insect", "iron"],
  j: ["jacket", "jungle", "jelly"],
  k: ["kitten", "kettle", "kingdom"],
  l: ["ladder", "lemon", "lizard"],
  m: ["mango", "market", "mirror"],
  n: ["needle", "number", "napkin"],
  o: ["orange", "ocean", "onion"],
  p: ["pencil", "planet", "pepper"],
  q: ["queen", "quiet", "quilt"],
  r: ["rabbit", "rocket", "river"],
  s: ["silver", "summer", "spider"],
  t: ["tiger", "table", "tomato"],
  u: ["umbrella", "uncle", "unicorn"],
  v: ["violin", "valley", "velvet"],
  w: ["window", "winter", "wagon"],
  x: ["xylophone"],
  y: ["yellow", "yogurt", "yacht"],
  z: ["zebra", "zipper", "zigzag"],
};

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function openWordChain(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Word Chain" }).first().click();
  await joinAs(page, nickname);
}

/** The letter the next word needs, read off the screen. */
async function letterOn(page: Page): Promise<string> {
  return (await page.locator(".chain-letter").innerText()).trim().toLowerCase();
}

/** Plays a real word for the letter shown, one not used yet in the chain. */
async function playWord(page: Page, used: Set<string>) {
  const letter = await letterOn(page);
  // The game's own starting word counts as used too.
  const chain = await page
    .getByRole("list", { name: /^The chain/ })
    .getByRole("listitem")
    .allTextContents();
  for (const word of chain) used.add(word.trim().toLowerCase());
  const word = WORDS[letter]!.find((w) => !used.has(w))!;
  used.add(word);
  const field = page.getByLabel(/^A word/);
  await field.fill(word);
  await field.press("Enter");
  return word;
}

test("solo: words join the chain, a made-up word costs a life, three end it", async ({ page }) => {
  await openWordChain(page, "Ada");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await expect(page.getByText("Your turn!")).toBeVisible({ timeout: 15_000 });

  const used = new Set<string>();
  const chain = page.getByRole("list", { name: /^The chain/ }).getByRole("listitem");
  for (let i = 1; i <= 3; i++) {
    const word = await playWord(page, used);
    await expect(chain).toHaveCount(1 + i);
    await expect(chain.last()).toHaveText(word);
  }

  // The wrong first letter is caught on the screen and costs nothing.
  const field = page.getByLabel(/^A word/);
  const letter = await letterOn(page);
  const wrong = letter === "q" ? "zebra" : "quilt";
  await field.fill(wrong);
  await field.press("Enter");
  await expect(page.locator(".chain-note")).toContainText("Start with");

  // A made-up word starting right costs a life; three and the chain is over.
  for (let i = 0; i < 3; i++) {
    const l = await letterOn(page);
    // A different word each time, so the last one's message isn't taken for this one's.
    const madeUp = `${l}zqxv${"bcd"[i]}`;
    await field.fill(madeUp);
    await field.press("Enter");
    if (i < 2)
      await expect(page.locator(".chain-event")).toContainText(`“${madeUp}” isn't a word we know`);
  }
  await expect(page.getByRole("heading", { name: "Word Chain Results" })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator(".solo-score .big-score")).toHaveText("3");
});

test("two players take turns, and it's clear whose turn it is", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openWordChain(host, "Ada");
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Bayo");
  await expect(host.getByText("Bayo", { exact: true })).toBeVisible({ timeout: 10_000 });
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  const yourTurn = async (page: Page) => page.getByText("Your turn!").isVisible();
  await expect
    .poll(async () => (await yourTurn(host)) !== (await yourTurn(guest)), { timeout: 15_000 })
    .toBe(true);
  const [first, second] = (await yourTurn(host)) ? [host, guest] : [guest, host];
  const firstName = first === host ? "Ada" : "Bayo";
  await expect(second.locator(".chain-who")).toContainText(`${firstName}’s turn`, {
    timeout: 10_000,
  });

  // No field out of turn, and stray typing goes nowhere; it stays focused to keep phones' keyboards up.
  const field = second.locator(".chain-field");
  const input = second.locator("#chain-word");
  await expect(second.locator(".chain-wait")).toHaveText(`${firstName} is thinking of a word…`);
  await expect(field).toHaveCSS("opacity", "0");
  // The line sits where the field was, clear of the players under it.
  const line = (await second.locator(".chain-wait").boundingBox())!;
  const place = (await field.boundingBox())!;
  const facesBelow = async () =>
    (await second.locator(".play-faces").boundingBox())!.y - (await field.boundingBox())!.y;
  const waitingGap = await facesBelow();
  expect(line.y).toBeGreaterThanOrEqual(place.y);
  expect(line.y + line.height).toBeLessThanOrEqual(place.y + place.height);
  await expect(input).toBeFocused();
  await second.keyboard.type("early");
  await expect(input).toHaveValue("");

  const used = new Set<string>();
  const word = await playWord(first, used);
  await expect(second.getByText("Your turn!")).toBeVisible({ timeout: 10_000 });
  await expect(
    second
      .getByRole("list", { name: /^The chain/ })
      .getByRole("listitem")
      .last(),
  ).toHaveText(word);
  await expect(field).toHaveCSS("opacity", "1");
  expect(await facesBelow()).toBeCloseTo(waitingGap, 0);
  await expect(input).toBeFocused();
  await expect(first.locator(".chain-field")).toHaveCSS("opacity", "0");
  // Lives show with each player's score.
  await expect(first.locator(".chain-turn")).not.toHaveClass(/mine/);
});

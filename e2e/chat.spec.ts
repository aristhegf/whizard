import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

test.describe.configure({ timeout: 60_000 });

async function join(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.locator(".lobby")).toBeVisible();
}

/** Two players in the lobby of a room for Patterns. */
async function twoPlayers(host: Page, browser: Browser): Promise<Page> {
  await host.goto("/games");
  await host
    .getByRole("button", { name: /^Play Pattern/ })
    .first()
    .click();
  await join(host, "Ada");
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(host.url());
  await join(friend, "Tolu");
  return friend;
}

const chat = (page: Page) => page.getByRole("dialog", { name: "Room Chat" });
const box = (page: Page) => page.getByRole("textbox", { name: "Room chat message" });
const message = (page: Page, text: string) => page.locator(".chat-list > li", { hasText: text });

async function say(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(box(page)).toHaveValue("");
}

/** A real finger on the screen: down on the element, along by `dx`, held for `ms`, and up. */
async function touch(page: Page, target: Locator, { dx = 0, ms = 0 }) {
  // The sheet slides up; wait for it to be where it will stay.
  await target.evaluate(async (el) => {
    await Promise.all(
      el
        .closest("dialog")!
        .getAnimations()
        .map((a) => a.finished),
    );
  });
  const at = (await target.boundingBox())!;
  const x = at.x + 20;
  const y = at.y + at.height / 2;
  const finger = await page.context().newCDPSession(page);
  await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; dx && i <= 8; i++) {
    await finger.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + (dx * i) / 8, y }],
    });
  }
  await page.waitForTimeout(ms);
  await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("reacting by holding a message, and replying by sliding it or holding it", async ({
  page,
  browser,
}) => {
  const friend = await twoPlayers(page, browser);
  await friend.getByRole("button", { name: "Chat", exact: true }).click();
  await say(friend, "Who is ready?");

  await page.getByRole("button", { name: "Chat, 1 new" }).click();
  // The box to write in is one line tall, however little has been said.
  expect((await page.locator(".chat-field").boundingBox())!.height).toBeLessThan(50);

  const asked = message(page, "Who is ready?");
  await touch(page, asked.locator(".chat-bubble"), { ms: 600 });
  await page.getByRole("button", { name: "React with 🔥" }).click();
  await expect(
    message(friend, "Who is ready?").getByRole("button", { name: "🔥 from Ada" }),
  ).toBeVisible();
  // Tapping your own reaction takes it off again.
  await asked.getByRole("button", { name: "🔥 from You" }).click();
  await expect(message(friend, "Who is ready?").locator(".chat-reactions")).toHaveCount(0);

  await touch(page, asked.locator(".chat-bubble"), { dx: 110 });
  await expect(page.locator(".chat-replying")).toContainText("Tolu");
  await say(page, "Me!");
  await expect(message(friend, "Me!").locator(".chat-quote")).toHaveText("YouWho is ready?");

  await touch(friend, message(friend, "Me!").locator(".chat-text"), { ms: 600 });
  await friend.getByRole("button", { name: "Reply", exact: true }).click();
  await say(friend, "Good");
  await expect(message(page, "Good").locator(".chat-quote")).toHaveText("YouMe!");
});

test("Whizard emojis have the face of whoever sent them", async ({ page, browser }) => {
  const friend = await twoPlayers(page, browser);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await box(page).fill("I won ");
  await page.getByRole("button", { name: "Emoji", exact: true }).click();
  const picker = page.getByRole("group", { name: "Add an emoji" });
  await picker.getByRole("button", { name: "You’re finished" }).click();
  await page.getByRole("button", { name: "Send message" }).click();

  await friend.getByRole("button", { name: "Chat, 1 new" }).click();
  const said = message(friend, "I won");
  const emoji = said.locator(".chat-text").getByRole("img", { name: "You’re finished" });
  await expect(emoji).toHaveCSS("background-image", /^url/);
  // As wide as its picture, whatever the text's own font has for it.
  const size = (await emoji.boundingBox())!;
  expect(size.width / size.height).toBeCloseTo(1, 1);

  await touch(friend, said.locator(".chat-text"), { ms: 600 });
  await friend.getByRole("button", { name: "React with Laughing" }).click();
  await expect(
    message(page, "I won").getByRole("button", { name: "Laughing from Tolu" }),
  ).toBeVisible();
});

test("the emoji button adds emoji where the caret is", async ({ page, browser }) => {
  // A phone's keyboard, up while the box is typed in: it covers half of what's seen of the page.
  await page.addInitScript(() => {
    const seen = Object.assign(new EventTarget(), { offsetTop: 0, height: innerHeight });
    Object.defineProperty(window, "visualViewport", { value: seen });
    const resize = () => {
      const typing = !!document.activeElement?.matches("textarea");
      seen.height = typing ? innerHeight / 2 : innerHeight;
      seen.dispatchEvent(new Event("resize"));
    };
    addEventListener("focusin", resize);
    addEventListener("focusout", () => requestAnimationFrame(resize));
  });
  const friend = await twoPlayers(page, browser);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await box(page).fill("Nice  one");
  // The box is above the keyboard, and the emoji button's tap isn't lost as the keyboard goes.
  await expect
    .poll(async () => {
      const field = (await box(page).boundingBox())!;
      return field.y + field.height;
    })
    .toBeLessThan(page.viewportSize()!.height / 2);
  await box(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
  await page.getByRole("button", { name: "Emoji", exact: true }).click();
  const picker = page.getByRole("group", { name: "Add an emoji" });
  await picker.getByRole("button", { name: "🎯", exact: true }).click();
  await picker.getByRole("button", { name: "🏆", exact: true }).click();
  await expect(box(page)).toHaveValue("Nice 🎯🏆 one");
  await page.getByRole("button", { name: "Send message" }).click();
  await friend.getByRole("button", { name: "Chat, 1 new" }).click();
  await expect(message(friend, "Nice 🎯🏆 one")).toBeVisible();
});

test("the chat carries on through games, and a game starting closes its sheet", async ({
  page,
  browser,
}) => {
  const friend = await twoPlayers(page, browser);
  await friend.getByRole("button", { name: "Chat", exact: true }).click();
  await say(friend, "Before the game");
  await page.getByRole("button", { name: /start game/i }).press("Enter");
  await expect(chat(friend)).toHaveCount(0);
  await expect(friend.locator("button.pat-choice")).toHaveCount(4, { timeout: 15_000 });

  // In the game it's the same chat, for both of them.
  await friend.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(message(friend, "Before the game")).toBeVisible();
  await say(friend, "During the game");
  await page.getByRole("button", { name: "Chat, 2 new" }).click();
  await expect(message(page, "During the game")).toBeVisible();

  // Coming back to the page brings it all back too, and so does going back to the room.
  await friend.reload();
  await expect(friend.locator("button.pat-choice")).toHaveCount(4, { timeout: 15_000 });
  await friend.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(friend.locator(".chat-list > li")).toHaveCount(2);
  await page.getByRole("button", { name: "Close chat" }).click();
  await page.getByRole("button", { name: "Quit" }).click();
  await page.getByRole("button", { name: "End for everyone" }).click();
  await expect(page.locator(".lobby")).toBeVisible();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.locator(".chat-list > li")).toHaveCount(2);
});

import { expect, test } from "@playwright/test";
import { PROTOCOL_VERSION } from "../packages/protocol/src/index";
import { closeSheet, openSettings, setting } from "./lobby";
import { signUpPro, uniqueUsername, withPasskeys } from "./passkeys";

test("a Pro host's room takes more than 20 people, and they all play", async ({ page }) => {
  test.setTimeout(90_000);
  await withPasskeys(page);
  await signUpPro(page, uniqueUsername());
  const code = await page.evaluate(async () => {
    const settings = {
      category: "general-knowledge",
      variant: "classic",
      difficulty: "easy",
      count: 5,
      timeLimitSeconds: 20,
    };
    const response = await fetch("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ game: "quiz", settings }),
    });
    return ((await response.json()) as { code: string }).code;
  });
  await page.goto(`/r/${code}`);
  const join = page.getByRole("button", { name: /^Join/ });
  await expect(join.or(page.locator(".lobby")).first()).toBeVisible();
  if (await join.isVisible()) await join.click();
  await expect(page.getByText("1/50 players")).toBeVisible();

  // The rest of the class, straight to the room.
  const students = Array.from({ length: 24 }, (_, i) => {
    const socket = new WebSocket(`ws://localhost:4173/api/rooms/${code}/ws`);
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          type: "join",
          protocolVersion: PROTOCOL_VERSION,
          nickname: `Student ${i + 1}`,
        }),
      );
    const views: { playerCount: number; stage: { kind: string } }[] = [];
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as {
        type: string;
        view: (typeof views)[number];
      };
      if (message.type === "game") views.push(message.view);
    };
    return { socket, views };
  });
  await expect(page.getByText("25/50 players")).toBeVisible();
  await openSettings(page);
  await expect(setting(page, "Max Players")).toHaveAttribute("data-value", "50");
  await closeSheet(page);

  await page.getByRole("button", { name: /^Slide to Play: start game/ }).focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => students.every((s) => s.views.at(-1)?.stage.kind === "question"))
    .toBe(true);
  expect(students[23]!.views.at(-1)!.playerCount).toBe(25);
  for (const { socket } of students) socket.close();
});

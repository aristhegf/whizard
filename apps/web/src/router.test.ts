import { describe, expect, it } from "vitest";
import { parseRoute } from "./router";

describe("parseRoute", () => {
  it("resolves home, core pages, and legacy spelling redirects", () => {
    expect(parseRoute("/")).toEqual({ name: "home" });
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("/games")).toEqual({ name: "games" });
    expect(parseRoute("/games/quiz")).toEqual({ name: "topics" });
    expect(parseRoute("/games/jigsaw")).toEqual({ name: "jigsaw" });
    expect(parseRoute("/organisations")).toEqual({ name: "organisations" });
    expect(parseRoute("/organizations")).toEqual({ name: "organisations" });
    expect(parseRoute("/account/settings")).toEqual({ name: "settings" });
    expect(parseRoute("/settings")).toEqual({ name: "settings" });
  });

  it("resolves category hubs, games, alias /games/logic, quiz topics, and guides", () => {
    expect(parseRoute("/games/brain-games")).toEqual({ name: "category", slug: "brain-games" });
    expect(parseRoute("/games/puzzles")).toEqual({ name: "category", slug: "puzzles" });
    expect(parseRoute("/games/word-and-skill")).toEqual({
      name: "category",
      slug: "word-and-skill",
    });
    expect(parseRoute("/games/party-and-social")).toEqual({
      name: "category",
      slug: "party-and-social",
    });
    expect(parseRoute("/games/couples")).toEqual({ name: "category", slug: "couples" });
    expect(parseRoute("/games/sudoku")).toEqual({ name: "game", slug: "sudoku" });
    expect(parseRoute("/games/logic")).toEqual({ name: "game", slug: "logic" });
    expect(parseRoute("/games/impostor")).toEqual({ name: "game", slug: "impostor" });
    expect(parseRoute("/quiz/bible")).toEqual({ name: "quizTopic", topic: "bible" });
    expect(parseRoute("/play-with-friends")).toEqual({
      name: "guide",
      slug: "play-with-friends",
    });
    expect(parseRoute("/study-and-exams")).toEqual({ name: "guide", slug: "study-and-exams" });
  });

  it("returns notFound instead of home for unknown routes", () => {
    expect(parseRoute("/does-not-exist")).toEqual({ name: "notFound", path: "/does-not-exist" });
    expect(parseRoute("/games/not-a-game")).toEqual({
      name: "notFound",
      path: "/games/not-a-game",
    });
    expect(parseRoute("/foo/bar/baz")).toEqual({ name: "notFound", path: "/foo/bar/baz" });
  });
});

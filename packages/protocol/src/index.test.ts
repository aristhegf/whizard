import { describe, expect, it } from "vitest";
import {
  CHAT_QUICK_REACTIONS,
  plainChatText,
  WHIZARD_EMOJIS,
  encode,
  MAX_MESSAGE_BYTES,
  parseClientMessage,
  parseServerMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from "./index";

describe("parseClientMessage", () => {
  it("accepts a valid ping", () => {
    expect(parseClientMessage(encode({ type: "ping", t: 12.5 }))).toEqual({
      type: "ping",
      t: 12.5,
    });
  });

  it("rejects malformed JSON", () => {
    expect(parseClientMessage("{not json")).toBeNull();
  });

  it("accepts the host's endRoom", () => {
    expect(parseClientMessage(encode({ type: "endRoom" }))).toEqual({ type: "endRoom" });
  });

  it("accepts live emoji reactions and rejects unknown emojis", () => {
    expect(parseClientMessage(encode({ type: "react", emoji: "🔥" }))).toEqual({
      type: "react",
      emoji: "🔥",
    });
    expect(parseClientMessage(JSON.stringify({ type: "react", emoji: "💣" }))).toBeNull();
  });

  it("reads a message's Whizard emojis as ordinary ones", () => {
    const [laugh] = WHIZARD_EMOJIS;
    expect(plainChatText(`Me o ${laugh.char}${laugh.char}`)).toBe("Me o 😂😂");
    for (const { char, plain } of WHIZARD_EMOJIS) expect(plainChatText(char)).toBe(plain);
  });

  it("accepts room chat messages and rejects empty or oversized text", () => {
    expect(parseClientMessage(encode({ type: "chat", text: "gg everyone!" }))).toEqual({
      type: "chat",
      text: "gg everyone!",
    });
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: "" }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: "x".repeat(201) }))).toBeNull();
  });

  it("takes chat reactions the picker offers, or none, and nothing else", () => {
    const react = (emoji: unknown) =>
      parseClientMessage(JSON.stringify({ type: "chatReact", messageId: "m1", emoji }));
    for (const emoji of [...CHAT_QUICK_REACTIONS, "🎯", WHIZARD_EMOJIS[0].char, null]) {
      expect(react(emoji)).toEqual({ type: "chatReact", messageId: "m1", emoji });
    }
    expect(react("hi")).toBeNull();
    expect(react("")).toBeNull();
  });

  it("rejects unknown message types", () => {
    expect(parseClientMessage(JSON.stringify({ type: "hack" }))).toBeNull();
  });

  it("rejects messages with missing fields", () => {
    expect(parseClientMessage(JSON.stringify({ type: "ping" }))).toBeNull();
  });

  it("rejects binary frames", () => {
    expect(parseClientMessage(new ArrayBuffer(8))).toBeNull();
  });

  it("rejects oversized messages", () => {
    const padded = JSON.stringify({ type: "ping", t: 1, pad: "x".repeat(MAX_MESSAGE_BYTES) });
    expect(parseClientMessage(padded)).toBeNull();
  });

  it("accepts server messages far bigger than a player may send", () => {
    // A finished 20-question game's review is well over the player limit.
    const view = { review: Array.from({ length: 20 }, () => "x".repeat(600)) };
    const message = encode({ type: "game", view });
    expect(message.length).toBeGreaterThan(MAX_MESSAGE_BYTES);
    expect(parseServerMessage(message)).toEqual({ type: "game", view });
  });
});

describe("join messages", () => {
  it("accepts a first join and a rejoin", () => {
    const first = { type: "join", protocolVersion: PROTOCOL_VERSION, nickname: "Ada" } as const;
    expect(parseClientMessage(encode(first))).toEqual(first);
    const rejoin = { ...first, sessionToken: "abc" };
    expect(parseClientMessage(encode(rejoin))).toEqual(rejoin);
  });

  it("requires a protocol version", () => {
    expect(parseClientMessage(JSON.stringify({ type: "join", nickname: "Ada" }))).toBeNull();
  });
});

describe("parseServerMessage", () => {
  it("round-trips a pong", () => {
    const pong = { type: "pong", t: 1, serverTime: 2 } as const;
    expect(parseServerMessage(encode(pong))).toEqual(pong);
  });

  it("round-trips a live reaction", () => {
    const reaction = {
      type: "reaction",
      id: "r1",
      playerId: "p1",
      nickname: "Ada",
      emoji: "🔥",
      at: 42,
    } as const;
    expect(parseServerMessage(encode(reaction))).toEqual(reaction);
  });

  it("round-trips a chat message", () => {
    const chat = {
      type: "chat",
      message: {
        id: "m1",
        playerId: "p1",
        nickname: "Ada",
        avatar: "a03",
        text: "ready?",
        at: 99,
      },
    } as const;
    expect(parseServerMessage(encode(chat))).toEqual(chat);
  });

  it("asks to watch a room without a name to play under", () => {
    const watch = { type: "watch", protocolVersion: PROTOCOL_VERSION } as const;
    expect(parseClientMessage(encode(watch))).toEqual(watch);
  });

  it("round-trips a welcome", () => {
    const welcome: ServerMessage = {
      type: "welcome",
      playerId: "p1",
      sessionToken: "secret",
      room: {
        code: "ABCDEF",
        hostId: "p1",
        players: [
          {
            id: "p1",
            nickname: "Ada",
            connected: true,
            username: null,
            avatar: "a03",
            mustSignIn: false,
          },
        ],
        phase: "lobby",
        game: { id: "quiz", settings: { count: 10 } },
        settings: { maxPlayers: 20, lateJoin: false, isPublic: false },
        limit: 20,
        sittingOut: [],
        playlist: [],
        nightScores: [],
        chat: [],
        screens: 0,
        claims: [],
      },
      serverTime: 123,
    };
    expect(parseServerMessage(encode(welcome))).toEqual(welcome);
  });

  it("rejects unknown error codes", () => {
    expect(
      parseServerMessage(JSON.stringify({ type: "error", code: "mystery", message: "?" })),
    ).toBeNull();
  });
});

describe("message ids", () => {
  it("carries an id on any message, and does without one", () => {
    const start = { type: "start", msgId: "abc1" } as const;
    expect(parseClientMessage(encode(start))).toEqual(start);
    expect(parseClientMessage(encode({ type: "start" }))).toEqual({ type: "start" });
    expect(parseClientMessage(JSON.stringify({ type: "start", msgId: "x".repeat(25) }))).toBeNull();
    expect(parseServerMessage(encode({ type: "ack", id: "abc1" }))).toEqual({
      type: "ack",
      id: "abc1",
    });
  });
});

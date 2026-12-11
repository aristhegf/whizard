import { HIGHER_LOWER_CATEGORIES, HIGHER_LOWER_MAX_ROUNDS } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import {
  HIGHER_LOWER_DECKS,
  HIGHER_LOWER_FILES,
  drawContent,
  drawHigherLower,
  fairPair,
} from "./index";
import { normalize } from "./quality";

const cards = HIGHER_LOWER_DECKS.flatMap((d) => d.cards);
const deckOf = new Map(HIGHER_LOWER_DECKS.flatMap((d) => d.cards.map((c) => [c.id, d])));

describe("higher or lower cards", () => {
  it("has at least 300 cards, in every category", () => {
    expect(cards.length).toBeGreaterThanOrEqual(300);
    for (const { id } of HIGHER_LOWER_CATEGORIES) {
      if (id === "mixed") continue;
      const file = HIGHER_LOWER_FILES[id] as { category: string; cards: unknown[] }[];
      expect(file.length, id).toBeGreaterThan(0);
      for (const deck of file) expect(deck.category, id).toBe(id);
      expect(file.flatMap((d) => d.cards).length, id).toBeGreaterThanOrEqual(40);
    }
  });

  it("gives every card a year and a source", () => {
    for (const card of cards) {
      expect(Number.isInteger(card.year), card.id).toBe(true);
      expect(card.year, card.id).toBeGreaterThanOrEqual(1800);
      expect(card.year, card.id).toBeLessThanOrEqual(2026);
      expect(card.source.trim().length, card.id).toBeGreaterThan(2);
      expect(card.value, card.id).toBeGreaterThan(0);
    }
  });

  it("has unique card ids, and no card twice in a deck", () => {
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    for (const deck of HIGHER_LOWER_DECKS) {
      const names = deck.cards.map((c) => normalize(`${c.name} ${c.detail ?? ""}`));
      expect(new Set(names).size, deck.id).toBe(names.length);
    }
  });

  it("dates a card in a deck of years by the year itself", () => {
    for (const deck of HIGHER_LOWER_DECKS.filter((d) => d.years)) {
      for (const card of deck.cards) expect(card.year, card.id).toBe(card.value);
    }
  });

  it("has enough fair pairs in every deck to make a chain", () => {
    for (const deck of HIGHER_LOWER_DECKS) {
      for (const card of deck.cards) {
        expect(
          deck.cards.some((other) => other !== card && fairPair(deck, card, other)),
          card.id,
        ).toBe(true);
      }
    }
  });
});

describe("drawing a higher or lower chain", () => {
  it("chains the rounds, never pairs equal or too-close values, and never repeats a card", () => {
    for (const { id } of HIGHER_LOWER_CATEGORIES) {
      for (const seed of [1, 2, 3, 42]) {
        const rounds = drawHigherLower(id, HIGHER_LOWER_MAX_ROUNDS, seed);
        expect(rounds.length, id).toBe(HIGHER_LOWER_MAX_ROUNDS);
        const seen = new Set<string>();
        rounds.forEach((round, i) => {
          const deck = deckOf.get(round.b.id)!;
          expect(deckOf.get(round.a.id), round.id).toBe(deck);
          expect(round.metric.id).toBe(deck.id);
          expect(round.id).toBe(round.b.id);
          expect(fairPair(deck, round.a, round.b), round.id).toBe(true);
          const previous = rounds[i - 1];
          if (previous?.b.id !== round.a.id) {
            expect(seen.has(round.a.id), round.a.id).toBe(false);
            seen.add(round.a.id);
          }
          expect(seen.has(round.b.id), round.b.id).toBe(false);
          seen.add(round.b.id);
        });
      }
    }
  });

  it("is the same for the same seed, and Mixed reaches several categories", () => {
    expect(drawHigherLower("mixed", 20, 7)).toEqual(drawHigherLower("mixed", 20, 7));
    const categories = new Set(
      drawHigherLower("mixed", 30, 7).map((r) => deckOf.get(r.b.id)!.category),
    );
    expect(categories.size).toBeGreaterThanOrEqual(4);
  });

  it("puts the cards seen lately last", () => {
    const first = drawHigherLower("football", 10, 5);
    const again = drawHigherLower("football", 10, 5, { recent: first.map((r) => r.id) });
    const overlap = again.filter((r) => first.some((f) => f.id === r.id));
    expect(overlap.length).toBeLessThan(first.length / 2);
  });

  it("is served through drawContent", () => {
    const rounds = drawContent({ kind: "higher-lower-rounds", category: "nigeria", count: 5 }, 9);
    expect(rounds).toHaveLength(5);
  });
});

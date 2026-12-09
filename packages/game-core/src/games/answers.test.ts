import { describe, expect, it } from "vitest";
import { editDistance, matchesAnswer, normalizeAnswer, typoAllowance } from "./answers";

describe("normalizeAnswer", () => {
  it("ignores case, accents, punctuation, spacing and a leading article", () => {
    expect(normalizeAnswer("  The Lion-King! ")).toBe("lion king");
    expect(normalizeAnswer("Galápagos")).toBe("galapagos");
    expect(normalizeAnswer("Fish & Chips")).toBe("fish and chips");
    expect(normalizeAnswer("Lady's   finger")).toBe("ladys finger");
    expect(normalizeAnswer("An egg")).toBe("egg");
  });

  it("keeps an article that is the whole answer", () => {
    expect(normalizeAnswer("The")).toBe("the");
  });
});

describe("editDistance", () => {
  it("counts insertions, deletions, substitutions and swaps", () => {
    expect(editDistance("giraffe", "giraffe")).toBe(0);
    expect(editDistance("girafe", "giraffe")).toBe(1);
    expect(editDistance("giarffe", "giraffe")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
  });

  it("stops early past the limit", () => {
    expect(editDistance("abcdefgh", "zyxwvuts", 2)).toBe(3);
  });
});

describe("matchesAnswer", () => {
  const parrot = ["African grey parrot", "african grey", "grey parrot"];

  it("accepts the answer however it's written", () => {
    expect(matchesAnswer("african GREY parrot", parrot)).toBe(true);
    expect(matchesAnswer("The African Grey Parrot.", parrot)).toBe(true);
    expect(matchesAnswer("africangreyparrot", parrot)).toBe(true);
  });

  it("accepts aliases", () => {
    expect(matchesAnswer("grey parrot", parrot)).toBe(true);
  });

  it("forgives a small typo on longer answers only", () => {
    expect(typoAllowance(3)).toBe(0);
    expect(matchesAnswer("afrcan grey parrot", parrot)).toBe(true);
    expect(matchesAnswer("chamelon", ["Chameleon"])).toBe(true);
    expect(matchesAnswer("car", ["Cat"])).toBe(false);
    expect(matchesAnswer("bat", ["Cat"])).toBe(false);
    expect(matchesAnswer("niger", ["Nigeria"])).toBe(false);
  });

  it("refuses wrong and empty guesses", () => {
    expect(matchesAnswer("parrot", parrot)).toBe(false);
    expect(matchesAnswer("  !! ", parrot)).toBe(false);
  });
});

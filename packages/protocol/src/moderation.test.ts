import { describe, expect, it } from "vitest";
import { reactionsForSeason } from "./index";
import { blockedWordIn, resolveActiveSeason } from "./moderation";

const words = [
  { word: "troll", anywhere: false },
  { word: "badword", anywhere: true },
];

describe("blocked words in names", () => {
  it("catches a blocked word however it's written", () => {
    for (const name of ["troll", "TROLL", "Tr0ll", "t r o l l", "t.r.o.l.l", "trooolll", "trôll"]) {
      expect(blockedWordIn(name, words), name).toBe("troll");
    }
  });

  it("matches whole words unless the word is blocked anywhere", () => {
    expect(blockedWordIn("Ada the troll", words)).toBe("troll");
    // "troll" alone, as a whole word only, doesn't catch a longer word.
    expect(blockedWordIn("Trollope fan", words)).toBeNull();
    expect(blockedWordIn("mybadwordname", words)).toBe("badword");
    expect(blockedWordIn("b4dw0rd99", words)).toBe("badword");
  });

  it("lets ordinary names through", () => {
    for (const name of ["Ada", "Tolu 😀", "Chidi_2", "Ngozi O.", "Zoë"]) {
      expect(blockedWordIn(name, words), name).toBeNull();
    }
    expect(blockedWordIn("anything", [])).toBeNull();
  });
});

describe("resolveActiveSeason", () => {
  it("activates holiday mode Dec 1–30, new_year Dec 31–Jan 4, and null outside in auto mode", () => {
    expect(resolveActiveSeason("auto", new Date(2026, 10, 30))).toBeNull();
    expect(resolveActiveSeason("auto", new Date(2026, 11, 1))).toBe("holiday");
    expect(resolveActiveSeason("auto", new Date(2026, 11, 25))).toBe("holiday");
    expect(resolveActiveSeason("auto", new Date(2026, 11, 30))).toBe("holiday");
    expect(resolveActiveSeason("auto", new Date(2026, 11, 31))).toBe("new_year");
    expect(resolveActiveSeason("auto", new Date(2027, 0, 1))).toBe("new_year");
    expect(resolveActiveSeason("auto", new Date(2027, 0, 4))).toBe("new_year");
    expect(resolveActiveSeason("auto", new Date(2027, 0, 5))).toBeNull();
  });

  it("honours explicit admin overrides regardless of calendar date", () => {
    const midJuly = new Date(2026, 6, 15);
    const christmasDay = new Date(2026, 11, 25);
    expect(resolveActiveSeason("holiday", midJuly)).toBe("holiday");
    expect(resolveActiveSeason("new_year", midJuly)).toBe("new_year");
    expect(resolveActiveSeason("off", christmasDay)).toBeNull();
    expect(reactionsForSeason("holiday")).toContain("🎄");
    expect(reactionsForSeason("new_year")).toContain("🥂");
    expect(reactionsForSeason(null)).not.toContain("🎄");
  });
});

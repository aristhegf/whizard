/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BUNDLED_TOPIC_OG_IDS,
  CATALOG_GAMES,
  GAME_GROUPS,
  GUIDE_PAGES,
  TOPIC_SEO,
  cardWash,
  coverSmall,
  coverSrcSet,
  fewestPlayers,
  gameByAliasSlug,
  gameById,
  gameBySlug,
  groupById,
  groupBySlug,
  guideBySlug,
  isPlayable,
  topicSeoById,
  topicSeoFor,
} from "./catalog";
import { QUIZ_CATEGORIES } from "./games/quiz/settings";
import { GAME_IDS, gameModule, isGameId } from "./games/registry";
import { DEFAULT_OG_IMAGE } from "./seo";

const PUBLIC_DIR = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));

const BANNED_CONCEPTS = [
  "mental maths",
  "letter rush",
  "thinkalike",
  "guess the answer",
  "guess the song",
];

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return null;
  }
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
    if (len < 2 || offset + len > bytes.length) return null;
    // SOF0 (0xC0) baseline or SOF2 (0xC2) progressive
    if (marker === 0xc0 || marker === 0xc2) {
      const height = ((bytes[offset + 3] ?? 0) << 8) | (bytes[offset + 4] ?? 0);
      const width = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
      return { width, height };
    }
    offset += len;
  }
  return null;
}

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe("shared game catalog parity & taxonomy invariants", () => {
  it("keeps 1:1 parity between CATALOG_GAMES (23) and GAMES registry", () => {
    expect(CATALOG_GAMES).toHaveLength(23);
    expect(CATALOG_GAMES).toHaveLength(GAME_IDS.length);
    const catalogIds = new Set(CATALOG_GAMES.map((g) => g.id));
    expect(catalogIds.size).toBe(23);
    for (const id of GAME_IDS) {
      expect(catalogIds.has(id)).toBe(true);
    }
  });

  it("matches every game's player range against its live game module rules", () => {
    for (const game of CATALOG_GAMES) {
      expect(isGameId(game.id)).toBe(true);
      const { minPlayers, maxPlayers } = gameModule(game.id);
      expect(game.players).toBe(`${minPlayers}-${maxPlayers} players`);
      expect(fewestPlayers(game)).toBe(minPlayers);
      expect(isPlayable(game)).toBe(true);
    }
  });

  it("preserves cover, href, starts, and canonical landingPath contracts", () => {
    for (const game of CATALOG_GAMES) {
      if (game.id === "quiz") {
        expect(game.cover).toBeUndefined();
        expect(game.href).toBe("/games/quiz");
        expect(game.starts).toBeNull();
        expect(game.slug).toBe("quiz");
      } else if (game.id === "jigsaw") {
        expect(game.cover).toBe("/art/covers/jigsaw.webp");
        expect(game.href).toBe("/games/jigsaw");
        expect(game.starts).toBeNull();
        expect(game.slug).toBe("jigsaw");
      } else if (game.id === "logic") {
        expect(game.cover).toBe("/art/covers/logic.webp");
        expect(game.href).toBeNull();
        expect(game.starts).toBe("logic");
        expect(game.slug).toBe("sudoku");
        expect(game.aliasSlugs).toEqual(["logic"]);
      } else {
        expect(game.cover).toBe(`/art/covers/${game.id}.webp`);
        expect(game.href).toBeNull();
        expect(game.starts).toBe(game.id);
        expect(game.slug).toBe(game.id);
      }
      expect(game.landingPath).toBe(`/games/${game.slug}`);
      expect(game.ogImage).toBe(`/og/games/${game.slug}.jpg`);
    }
  });

  it("enforces the fixed 7-group taxonomy order and single category per game", () => {
    expect(GAME_GROUPS.map((g) => g.id)).toEqual([
      "all",
      "quiz",
      "brain",
      "puzzle",
      "skill",
      "party",
      "couples",
    ]);
    expect(GAME_GROUPS.map((g) => g.label)).toEqual([
      "All",
      "Quiz",
      "Brain Games",
      "Puzzles",
      "Word & Skill",
      "Party & Social",
      "Couples",
    ]);
    for (const group of GAME_GROUPS) {
      expect(group.name).toBe(group.label);
    }

    const categoryIds = new Set(GAME_GROUPS.filter((g) => g.id !== "all").map((g) => g.id));
    for (const game of CATALOG_GAMES) {
      expect(game.groups).toHaveLength(1);
      expect(categoryIds.has(game.groups[0])).toBe(true);
    }
    for (const group of GAME_GROUPS.filter((g) => g.id !== "all")) {
      const count = CATALOG_GAMES.filter((g) => g.groups[0] === group.id).length;
      expect(count).toBeGreaterThanOrEqual(1);
    }
  });

  it("has zero slug or alias collisions across games and categories", () => {
    const seen = new Set<string>();
    for (const game of CATALOG_GAMES) {
      expect(seen.has(game.slug)).toBe(false);
      seen.add(game.slug);
      for (const alias of game.aliasSlugs ?? []) {
        expect(seen.has(alias)).toBe(false);
        seen.add(alias);
      }
    }
    for (const group of GAME_GROUPS) {
      if (!group.slug || group.slug === "quiz") continue; // `/games/quiz` intentionally shared
      expect(seen.has(group.slug)).toBe(false);
      seen.add(group.slug);
    }
  });

  it("resolves lookup and formatting helpers accurately", () => {
    expect(gameById("logic")?.slug).toBe("sudoku");
    expect(gameBySlug("sudoku")?.id).toBe("logic");
    expect(gameBySlug("logic")).toBeUndefined();
    expect(gameByAliasSlug("logic")?.id).toBe("logic");
    expect(gameByAliasSlug("sudoku")).toBeUndefined();

    expect(groupBySlug("brain-games")?.id).toBe("brain");
    expect(groupBySlug("party-and-social")?.id).toBe("party");
    expect(groupById("couples")?.path).toBe("/games/couples");

    expect(guideBySlug("play-with-friends")?.path).toBe("/play-with-friends");
    expect(guideBySlug("study-and-exams")?.path).toBe("/study-and-exams");
    expect(guideBySlug("unknown")).toBeUndefined();

    expect(coverSmall("/art/covers/jigsaw.webp")).toBe("/art/covers/jigsaw-640.webp");
    expect(coverSrcSet("/art/covers/jigsaw.webp")).toBe(
      "/art/covers/jigsaw-640.webp 640w, /art/covers/jigsaw.webp 1280w",
    );
    expect(cardWash(["#ff8c1a", "#4a1530"])).toContain("linear-gradient(165deg, #ff8c1a");
  });
});

describe("quiz topics, guides, SEO length budgets & factual guardrails", () => {
  it("covers all 12 shipped QUIZ_CATEGORIES plus african-culture (and excludes holiday)", () => {
    expect(TOPIC_SEO).toHaveLength(13);
    expect(BUNDLED_TOPIC_OG_IDS).toHaveLength(13);
    for (const shipped of QUIZ_CATEGORIES) {
      const seo = topicSeoById(shipped.id);
      expect(seo).toBeDefined();
      expect(seo?.name).toBe(shipped.name);
      expect(seo?.tagline).toBe(shipped.tagline);
      expect(seo?.path).toBe(`/quiz/${shipped.id}`);
      expect(seo?.ogImage).toBe(`/og/topics/${shipped.id}.jpg`);
    }
    expect(topicSeoById("african-culture")?.ogImage).toBe("/og/topics/african-culture.jpg");
    expect(topicSeoById("holiday")).toBeUndefined();
    expect(BUNDLED_TOPIC_OG_IDS).not.toContain("holiday");
  });

  it("keeps all curated seoTitle (50–65 chars) and seoDescription (120–160 chars) in range", () => {
    const entries: { label: string; title: string; desc: string; faqs: readonly unknown[] }[] = [
      ...GAME_GROUPS.map((g) => ({
        label: `group:${g.id}`,
        title: g.seoTitle,
        desc: g.seoDescription,
        faqs: g.faqs,
      })),
      ...CATALOG_GAMES.map((g) => ({
        label: `game:${g.id}`,
        title: g.seoTitle,
        desc: g.seoDescription,
        faqs: g.faqs,
      })),
      ...TOPIC_SEO.map((t) => ({
        label: `topic:${t.id}`,
        title: t.seoTitle,
        desc: t.seoDescription,
        faqs: t.faqs,
      })),
      ...GUIDE_PAGES.map((g) => ({
        label: `guide:${g.slug}`,
        title: g.seoTitle,
        desc: g.seoDescription,
        faqs: g.faqs,
      })),
    ];

    for (const entry of entries) {
      expect(
        entry.title.length,
        `${entry.label} seoTitle "${entry.title}" (${entry.title.length})`,
      ).toBeGreaterThanOrEqual(50);
      expect(
        entry.title.length,
        `${entry.label} seoTitle "${entry.title}" (${entry.title.length})`,
      ).toBeLessThanOrEqual(65);
      expect(
        entry.desc.length,
        `${entry.label} seoDescription "${entry.desc}" (${entry.desc.length})`,
      ).toBeGreaterThanOrEqual(120);
      expect(
        entry.desc.length,
        `${entry.label} seoDescription "${entry.desc}" (${entry.desc.length})`,
      ).toBeLessThanOrEqual(160);
      expect(entry.faqs.length, `${entry.label} FAQs`).toBeGreaterThanOrEqual(3);
    }
  });

  it("validates rich metadata and valid relatedIds on every game", () => {
    for (const game of CATALOG_GAMES) {
      expect(game.longSummary.length).toBeGreaterThan(80);
      expect(game.howToPlay.length).toBeGreaterThanOrEqual(3);
      expect(game.modes.length).toBeGreaterThanOrEqual(3);
      expect(game.contentSummary.length).toBeGreaterThan(40);
      expect(game.greatFor.length).toBeGreaterThanOrEqual(3);
      expect(game.keywords.length).toBeGreaterThanOrEqual(3);
      expect(game.relatedIds.length).toBeGreaterThanOrEqual(3);
      const uniqueRelated = new Set(game.relatedIds);
      expect(uniqueRelated.size).toBe(game.relatedIds.length);
      for (const rel of game.relatedIds) {
        expect(isGameId(rel)).toBe(true);
        expect(rel).not.toBe(game.id);
      }
    }
  });

  it("keeps dynamic topicSeoFor() titles <= 65 chars and descriptions 120–160 chars for any input", () => {
    const cases = [
      { id: "bible", name: "Bible", tagline: "Stories, verses and wisdom", questionCount: 510 },
      { id: "african-culture", name: "African culture", questionCount: 140 },
      { id: "art", name: "Art", tagline: "Paintings & design", questionCount: 60 },
      {
        id: "west-african-civics",
        name: "West African Civics & Government",
        tagline: "Constitutions, regional treaties and civic history",
        questionCount: 95,
      },
      {
        id: "very-long-topic",
        name: "Contemporary West African Economic History and Public Policy Studies",
        tagline:
          "An exceptionally detailed university syllabus spanning sixty years of regional development",
        questionCount: 250,
      },
      {
        id: "control-chars",
        name: "  \u0000\n\t ",
        tagline: "",
        questionCount: 12,
      },
    ];

    for (const input of cases) {
      const result = topicSeoFor(input);
      expect(
        result.seoTitle.length,
        `title for ${input.id}: ${result.seoTitle}`,
      ).toBeLessThanOrEqual(65);
      expect(
        result.seoDescription.length,
        `desc for ${input.id}: ${result.seoDescription}`,
      ).toBeGreaterThanOrEqual(120);
      expect(
        result.seoDescription.length,
        `desc for ${input.id}: ${result.seoDescription}`,
      ).toBeLessThanOrEqual(160);
      expect(result.faqs.length).toBeGreaterThanOrEqual(3);
      if (BUNDLED_TOPIC_OG_IDS.includes(input.id)) {
        expect(result.ogImage).toBe(`/og/topics/${input.id}.jpg`);
      } else {
        expect(result.ogImage).toBe("/og/default.jpg");
      }
    }
  });

  it("contains zero unimplemented game names across catalog, topics, guides, and manifest", () => {
    const manifestRaw = readFileSync(`${PUBLIC_DIR}/manifest.webmanifest`, "utf8");
    const manifest = JSON.parse(manifestRaw) as { name: string; description: string };
    expect(manifest.name).toBe("Whizard");
    expect(manifest.description).toContain("23");
    expect(manifest.description.toLowerCase()).toContain("no sign-up");

    const serialized = JSON.stringify({
      GAME_GROUPS,
      CATALOG_GAMES,
      TOPIC_SEO,
      GUIDE_PAGES,
      manifest,
    }).toLowerCase();

    for (const banned of BANNED_CONCEPTS) {
      expect(serialized, `Unexpected banned concept "${banned}"`).not.toContain(banned);
    }
  });
});

describe("on-disk 1200x630 JPEG Open Graph assets", () => {
  it("verifies all 37 OG JPEGs exist, are valid 1200x630 JPEGs, and stay under 250 KB", () => {
    const expectedPaths = [
      DEFAULT_OG_IMAGE,
      ...CATALOG_GAMES.map((g) => g.ogImage),
      ...TOPIC_SEO.map((t) => t.ogImage),
    ];
    expect(new Set(expectedPaths).size).toBe(37);

    for (const ogPath of expectedPaths) {
      const fullPath = `${PUBLIC_DIR}${ogPath}`;
      expect(existsSync(fullPath), `Missing OG asset ${ogPath}`).toBe(true);
      const bytes = readFileSync(fullPath);
      expect(bytes.byteLength, `Oversized OG asset ${ogPath}`).toBeLessThan(250 * 1024);
      expect(bytes.byteLength).toBeGreaterThan(10 * 1024);
      const dims = jpegDimensions(bytes);
      expect(dims, `Invalid JPEG header/SOF for ${ogPath}`).toEqual({ width: 1200, height: 630 });
    }

    // Confirm no stray or holiday files exist inside apps/web/public/og
    const actualFiles = collectFiles(`${PUBLIC_DIR}/og`);
    expect(actualFiles).toHaveLength(37);
    expect(existsSync(`${PUBLIC_DIR}/og/topics/holiday.jpg`)).toBe(false);
  });
});

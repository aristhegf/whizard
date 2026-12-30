import { describe, expect, it } from "vitest";
import { CATALOG_GAMES, GAME_GROUPS, GUIDE_PAGES } from "./catalog";
import { QUIZ_CATEGORIES } from "./games/quiz/settings";
import { gameModule } from "./games/registry";
import {
  CANONICAL_ORIGIN,
  DEFAULT_OG_IMAGE,
  DEFAULT_PRICING,
  canonicalUrl,
  resolveRouteSeo,
  serializeJsonLd,
  type DynamicSeoContext,
} from "./seo";

const BANNED_SCHEMA_TYPES = new Set([
  "HowTo",
  "CourseInfo",
  "LearningVideo",
  "SpecialAnnouncement",
  "ClaimReview",
  "SearchAction",
]);

const BANNED_SCHEMA_KEYS = new Set(["aggregateRating", "review", "potentialAction"]);

function collectGraphIssues(node: unknown, path = "$"): string[] {
  const issues: string[] = [];
  if (Array.isArray(node)) {
    node.forEach((item, idx) => issues.push(...collectGraphIssues(item, `${path}[${idx}]`)));
    return issues;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (BANNED_SCHEMA_KEYS.has(key)) {
        issues.push(`Forbidden key "${key}" at ${path}`);
      }
      if (key === "@type") {
        const types = Array.isArray(value) ? value : [value];
        for (const t of types) {
          if (typeof t === "string" && BANNED_SCHEMA_TYPES.has(t)) {
            issues.push(`Forbidden @type "${t}" at ${path}`);
          }
        }
      }
      issues.push(...collectGraphIssues(value, `${path}.${key}`));
    }
  }
  return issues;
}

function getGraphNodes(jsonLd: Record<string, unknown>): Record<string, unknown>[] {
  const graph = jsonLd["@graph"];
  expect(Array.isArray(graph)).toBe(true);
  return graph as Record<string, unknown>[];
}

function hasType(node: Record<string, unknown>, target: string): boolean {
  const raw = node["@type"];
  return Array.isArray(raw) ? raw.includes(target) : raw === target;
}

describe("canonicalUrl & serializeJsonLd security", () => {
  it("normalizes canonical URLs onto https://whizard.xyz", () => {
    expect(canonicalUrl("/")).toBe(`${CANONICAL_ORIGIN}/`);
    expect(canonicalUrl("")).toBe(`${CANONICAL_ORIGIN}/`);
    expect(canonicalUrl("/games/sudoku")).toBe(`${CANONICAL_ORIGIN}/games/sudoku`);
    expect(canonicalUrl("games/sudoku")).toBe(`${CANONICAL_ORIGIN}/games/sudoku`);
    expect(canonicalUrl("https://whizard.xyz/pricing")).toBe("https://whizard.xyz/pricing");
  });

  it("escapes script breakout tags and Unicode line separators in serializeJsonLd()", () => {
    const payload = {
      "@context": "https://schema.org",
      name: `</script><script>alert(1)</script><!--\u2028\u2029`,
    };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("\u2028");
    expect(serialized).not.toContain("\u2029");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(serialized)).toEqual(payload);
  });
});

describe("core public routes, category hubs, games, topics & guides", () => {
  it("resolves homepage / with isHome=true, WebSite (no SearchAction), and Organization", () => {
    const r = resolveRouteSeo("/", "");
    expect(r.status).toBe(200);
    expect(r.isHome).toBe(true);
    expect(r.canonical).toBe("https://whizard.xyz/");
    expect(r.robots).toContain("index, follow");
    expect(r.ogImage).toBe(`https://whizard.xyz${DEFAULT_OG_IMAGE}`);
    expect(r.ssrH1).toBe("Games are better together");
    expect(r.title.length).toBeGreaterThanOrEqual(50);
    expect(r.title.length).toBeLessThanOrEqual(65);
    expect(r.description.length).toBeGreaterThanOrEqual(120);
    expect(r.description.length).toBeLessThanOrEqual(160);

    expect(r.jsonLd).not.toBeNull();
    const nodes = getGraphNodes(r.jsonLd!);
    expect(nodes.some((n) => hasType(n, "WebSite"))).toBe(true);
    expect(nodes.some((n) => hasType(n, "Organization"))).toBe(true);
    expect(nodes.some((n) => hasType(n, "WebApplication"))).toBe(true);
    expect(collectGraphIssues(r.jsonLd)).toEqual([]);

    // Empty pathname normalizes to /
    expect(resolveRouteSeo("", "").canonical).toBe("https://whizard.xyz/");
  });

  it("resolves all 10 core public routes cleanly with valid title/description lengths and isHome=false on non-home", () => {
    const routes = [
      { path: "/", h1: "Games are better together", isHome: true },
      { path: "/games", h1: "All games", isHome: false },
      { path: "/daily", h1: "Today’s 5 Emoji Puzzles", isHome: false },
      { path: "/rooms", h1: "Open rooms", isHome: false },
      { path: "/leaderboard", h1: "Leaderboard", isHome: false },
      { path: "/stats", h1: "The world is playing Whizard", isHome: false },
      { path: "/organisations", h1: "For schools, churches and teams", isHome: false },
      { path: "/pricing", h1: "Playing is free", isHome: false },
      { path: "/about", h1: "More Than Just a Quiz.", isHome: false },
      { path: "/privacy", h1: "Privacy", isHome: false },
    ];

    for (const tc of routes) {
      const r = resolveRouteSeo(tc.path, "");
      expect(r.status, tc.path).toBe(200);
      expect(r.isHome, tc.path).toBe(tc.isHome);
      expect(r.ssrH1, tc.path).toBe(tc.h1);
      expect(r.canonical, tc.path).toBe(canonicalUrl(tc.path));
      expect(r.title.length, `${tc.path} title`).toBeGreaterThanOrEqual(50);
      expect(r.title.length, `${tc.path} title`).toBeLessThanOrEqual(65);
      expect(r.description.length, `${tc.path} desc`).toBeGreaterThanOrEqual(120);
      expect(r.description.length, `${tc.path} desc`).toBeLessThanOrEqual(160);
      expect(r.jsonLd, tc.path).not.toBeNull();
      expect(collectGraphIssues(r.jsonLd)).toEqual([]);

      const nodes = getGraphNodes(r.jsonLd!);
      expect(
        nodes.some((n) => hasType(n, "WebSite")),
        `${tc.path} WebSite`,
      ).toBe(tc.isHome);
    }
  });

  it("handles /games?kind= queries with canonical pointers and zero reflection", () => {
    for (const group of GAME_GROUPS.filter((g) => g.slug !== null)) {
      const r = resolveRouteSeo("/games", `?kind=${group.id}`);
      expect(r.status).toBe(200);
      expect(r.canonical).toBe(canonicalUrl(group.path));
      expect(r.robots).toBe("index, follow");
    }

    for (const search of [
      "?kind=all",
      "?kind=bogus",
      "?kind=<script>alert(1)</script>",
      "?kind=",
    ]) {
      const r = resolveRouteSeo("/games", search);
      expect(r.status).toBe(200);
      expect(r.canonical).toBe("https://whizard.xyz/games");
      expect(r.robots).toBe("index, follow");
      expect(r.title).not.toContain("<script>");
      expect(r.description).not.toContain("bogus");
    }

    // Non-kind tracking params stay richly indexable on /games
    const utm = resolveRouteSeo("/games", "?utm_source=whatsapp");
    expect(utm.status).toBe(200);
    expect(utm.canonical).toBe("https://whizard.xyz/games");
    expect(utm.robots).toContain("max-image-preview:large");
  });

  it("resolves all 6 category hubs with CollectionPage, ItemList, BreadcrumbList, and FAQPage", () => {
    for (const group of GAME_GROUPS.filter((g) => g.slug !== null)) {
      const r = resolveRouteSeo(group.path, "");
      expect(r.status).toBe(200);
      expect(r.canonical).toBe(canonicalUrl(group.path));
      expect(r.ssrFaqs.length).toBeGreaterThanOrEqual(3);
      expect(r.jsonLd).not.toBeNull();
      const nodes = getGraphNodes(r.jsonLd!);
      expect(nodes.some((n) => hasType(n, "CollectionPage"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "ItemList"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "BreadcrumbList"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "FAQPage"))).toBe(true);
      expect(collectGraphIssues(r.jsonLd)).toEqual([]);
    }
  });

  it("resolves all 23 live games with honest VideoGame/WebApplication player counts and zero fake ratings", () => {
    for (const game of CATALOG_GAMES) {
      const r = resolveRouteSeo(game.landingPath, "");
      expect(r.status, game.id).toBe(200);
      expect(r.canonical).toBe(canonicalUrl(game.landingPath));
      expect(r.ogImage).toBe(canonicalUrl(game.ogImage));
      expect(r.jsonLd).not.toBeNull();
      expect(collectGraphIssues(r.jsonLd)).toEqual([]);

      const nodes = getGraphNodes(r.jsonLd!);
      const gameNode = nodes.find((n) => hasType(n, "VideoGame"));
      expect(gameNode, `VideoGame node for ${game.id}`).toBeDefined();
      expect(hasType(gameNode!, "WebApplication")).toBe(true);
      const { minPlayers, maxPlayers } = gameModule(game.id);
      expect(gameNode!["numberOfPlayers"]).toEqual({
        "@type": "QuantitativeValue",
        minValue: minPlayers,
        maxValue: maxPlayers,
      });
      expect(gameNode!["playMode"]).toEqual(
        minPlayers === 1 ? ["SinglePlayer", "MultiPlayer"] : ["MultiPlayer"],
      );
      expect(nodes.some((n) => hasType(n, "BreadcrumbList"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "FAQPage"))).toBe(true);
    }
  });

  it("handles disabled games (ctx.gamesOff) with 200 noindex, follow and omits them from ItemLists", () => {
    const ctx: DynamicSeoContext = { gamesOff: ["impostor", "logic", "quiz"] };

    const imp = resolveRouteSeo("/games/impostor", "", ctx);
    expect(imp.status).toBe(200);
    expect(imp.robots).toBe("noindex, follow");
    expect(imp.cacheControl).toBe("no-store");
    expect(imp.jsonLd).toBeNull();
    expect(imp.ssrSummary.toLowerCase()).toContain("unavailable");

    // Alias `/games/logic` STILL 301s to `/games/sudoku`, which then shows noindex unavailable
    const logicAlias = resolveRouteSeo("/games/logic", "", ctx);
    expect(logicAlias.status).toBe(301);
    expect(logicAlias.redirectTo).toBe("/games/sudoku");

    const sudoku = resolveRouteSeo("/games/sudoku", "", ctx);
    expect(sudoku.status).toBe(200);
    expect(sudoku.robots).toBe("noindex, follow");
    expect(sudoku.cacheControl).toBe("no-store");

    const quiz = resolveRouteSeo("/games/quiz", "", ctx);
    expect(quiz.status).toBe(200);
    expect(quiz.robots).toBe("noindex, follow");
    expect(quiz.cacheControl).toBe("no-store");

    // Disabled games omitted from `/games` and category hub ItemList + ssrLinks
    const all = resolveRouteSeo("/games", "", ctx);
    const allList = getGraphNodes(all.jsonLd!).find((n) => hasType(n, "ItemList"));
    expect(allList?.["numberOfItems"]).toBe(20);
    expect(all.ssrLinks.some((l) => l.href === "/games/impostor")).toBe(false);
    expect(all.ssrLinks.some((l) => l.href === "/games/sudoku")).toBe(false);

    const party = resolveRouteSeo("/games/party-and-social", "", ctx);
    const partyList = getGraphNodes(party.jsonLd!).find((n) => hasType(n, "ItemList"));
    expect(partyList?.["numberOfItems"]).toBe(5);
    expect(party.ssrLinks.some((l) => l.href === "/games/impostor")).toBe(false);
  });

  it("resolves all 12 shipped quiz topics, live D1 topics, and 404s for disabled/0-question/unknown topics", () => {
    for (const topic of QUIZ_CATEGORIES) {
      const r = resolveRouteSeo(`/quiz/${topic.id}`, "");
      expect(r.status, topic.id).toBe(200);
      expect(r.canonical).toBe(`https://whizard.xyz/quiz/${topic.id}`);
      expect(r.ogImage).toBe(`https://whizard.xyz/og/topics/${topic.id}.jpg`);
      expect(r.jsonLd).not.toBeNull();
      const nodes = getGraphNodes(r.jsonLd!);
      const quizNode = nodes.find((n) => hasType(n, "Quiz"));
      expect(quizNode).toBeDefined();
      expect(hasType(quizNode!, "LearningResource")).toBe(true);
      expect(nodes.some((n) => hasType(n, "BreadcrumbList"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "FAQPage"))).toBe(true);
      expect(collectGraphIssues(r.jsonLd)).toEqual([]);
    }

    // african-culture is D1-only: 404 without liveTopics, 200 when live with count > 0
    expect(resolveRouteSeo("/quiz/african-culture", "").status).toBe(404);

    const liveCtx: DynamicSeoContext = {
      liveTopics: [
        {
          id: "african-culture",
          name: "African culture",
          tagline: "Heritage, history, food and music across Africa",
          questionCount: 150,
        },
        {
          id: "west-african-civics",
          name: "West African Civics",
          tagline: "Regional governance and constitutional milestones",
          questionCount: 45,
        },
        {
          id: "empty-topic",
          name: "Empty Topic",
          tagline: "No questions yet",
          questionCount: 0,
        },
        {
          id: "xss-topic",
          name: "</script><script>alert(1)</script>",
          tagline: "Testing JSON-LD escaping",
          questionCount: 12,
        },
      ],
      topicsOff: ["bible"],
    };

    const african = resolveRouteSeo("/quiz/african-culture", "", liveCtx);
    expect(african.status).toBe(200);
    expect(african.ogImage).toBe("https://whizard.xyz/og/topics/african-culture.jpg");

    const novel = resolveRouteSeo("/quiz/west-african-civics", "", liveCtx);
    expect(novel.status).toBe(200);
    expect(novel.ogImage).toBe("https://whizard.xyz/og/default.jpg");
    expect(novel.title.length).toBeLessThanOrEqual(65);
    expect(novel.description.length).toBeGreaterThanOrEqual(120);
    expect(novel.description.length).toBeLessThanOrEqual(160);

    // 0-question, disabled, missing, bare /quiz, and uppercase all return 404
    expect(resolveRouteSeo("/quiz/empty-topic", "", liveCtx).status).toBe(404);
    expect(resolveRouteSeo("/quiz/bible", "", liveCtx).status).toBe(404);
    expect(resolveRouteSeo("/quiz/unknown-topic", "", liveCtx).status).toBe(404);
    expect(resolveRouteSeo("/quiz", "").status).toBe(404);
    expect(resolveRouteSeo("/quiz/Bible", "").status).toBe(404);

    // Dynamic XSS inside liveTopics escapes safely in serializeJsonLd
    const xssTopic = resolveRouteSeo("/quiz/xss-topic", "", liveCtx);
    expect(xssTopic.status).toBe(200);
    const serialized = serializeJsonLd(xssTopic.jsonLd!);
    expect(serialized).not.toContain("</script>");
    expect(() => JSON.parse(serialized)).not.toThrow();
  });

  it("emits exact verbatim 6 PricingPage FAQs and 3 Offers (Free, Pro USD, Pro NGN)", () => {
    const r = resolveRouteSeo("/pricing", "");
    expect(r.status).toBe(200);
    expect(r.ssrFaqs.map((f) => f.q)).toEqual([
      "Do my friends need to pay?",
      "What files can I import?",
      "Do I need an account for Pro?",
      "Which games work in a big room?",
      "What if my group grows?",
      "Does it renew by itself?",
    ]);
    expect(r.ssrFaqs[3]?.a).toBe(
      "Quiz, Word Rush, Emoji Decoder and Spot It take everyone, except in Elimination. Other games take up to 20, and everyone else in the room watches. The biggest live room is 200 people; a test can take more.",
    );
    expect(r.ssrFaqs[4]?.a).toBe(
      "Pick a bigger size any time. What’s left of the month you paid for counts towards it.",
    );

    const nodes = getGraphNodes(r.jsonLd!);
    const appNode = nodes.find((n) => hasType(n, "WebApplication"));
    const offers = appNode?.["offers"] as { price: string; priceCurrency: string }[];
    expect(offers).toHaveLength(3);
    expect(offers.map((o) => `${o.price} ${o.priceCurrency}`)).toEqual([
      "0 USD",
      `${DEFAULT_PRICING.proUsd} USD`,
      `${DEFAULT_PRICING.proNgn} NGN`,
    ]);

    // Custom pricing override works cleanly
    const custom = resolveRouteSeo("/pricing", "", {
      pricing: { freePeople: 25, proUsd: 7, proNgn: 7000, peopleStep: 50, maxPeople: 500 },
    });
    const customApp = getGraphNodes(custom.jsonLd!).find((n) => hasType(n, "WebApplication"));
    const customOffers = customApp?.["offers"] as { price: string; priceCurrency: string }[];
    expect(customOffers.map((o) => `${o.price} ${o.priceCurrency}`)).toEqual([
      "0 USD",
      "7 USD",
      "7000 NGN",
    ]);
  });

  it("resolves both utility guides (/play-with-friends and /study-and-exams) as articles with FAQs", () => {
    for (const guide of GUIDE_PAGES) {
      const r = resolveRouteSeo(guide.path, "");
      expect(r.status).toBe(200);
      expect(r.ogType).toBe("article");
      expect(r.canonical).toBe(canonicalUrl(guide.path));
      expect(r.ssrFaqs.length).toBeGreaterThanOrEqual(3);
      expect(r.jsonLd).not.toBeNull();
      expect(collectGraphIssues(r.jsonLd)).toEqual([]);
      const nodes = getGraphNodes(r.jsonLd!);
      expect(nodes.some((n) => hasType(n, "FAQPage"))).toBe(true);
      expect(nodes.some((n) => hasType(n, "BreadcrumbList"))).toBe(true);
    }
  });
});

describe("1-hop 301 canonical redirects, security guards & true 404s", () => {
  it("emits 1-hop 301 redirects preserving query strings", () => {
    const cases: [string, string, string][] = [
      ["/index.html", "", "/"],
      ["/index.html/", "?ref=home", "/?ref=home"],
      ["/organizations", "", "/organisations"],
      ["/organizations/", "?utm=1", "/organisations?utm=1"],
      ["/games/logic", "", "/games/sudoku"],
      ["/games/logic/", "?src=old", "/games/sudoku?src=old"],
      ["/games/", "", "/games"],
      ["/games/", "kind=couples", "/games?kind=couples"],
      ["/games/impostor/", "", "/games/impostor"],
      ["/quiz/bible/", "", "/quiz/bible"],
      ["/about/", "", "/about"],
    ];

    for (const [pathname, search, expectedTarget] of cases) {
      const r = resolveRouteSeo(pathname, search);
      expect(r.status, `${pathname}${search}`).toBe(301);
      expect(r.redirectTo, `${pathname}${search}`).toBe(expectedTarget);
      expect(r.jsonLd).toBeNull();
      expect(r.robots).toBe("noindex, nofollow");
      expect(r.cacheControl).toBe("public, max-age=3600");
    }
  });

  it("never creates 301->404 chains, never open-redirects, never throws on malformed URI, and enforces lowercase parity", () => {
    const notFoundPaths = [
      "/does-not-exist",
      "/does-not-exist/",
      "/games/nope",
      "/games/nope/",
      "/quiz/",
      "/quiz/nope/",
      "//evil.com",
      "//evil.com/",
      "/games//sudoku",
      "/games/%E0%A4%A",
      "/quiz/%ZZ",
      "/Games",
      "/GAMES",
      "/games/Sudoku",
      "/quiz/Bible",
      "/ABOUT",
      "/admin/a/b/c",
      "/admin/<script>",
    ];

    for (const path of notFoundPaths) {
      const r = resolveRouteSeo(path, "");
      expect(r.status, path).toBe(404);
      expect(r.redirectTo, path).toBeUndefined();
      expect(r.canonical, path).toBeNull();
      expect(r.robots, path).toBe("noindex, nofollow");
      expect(r.jsonLd, path).toBeNull();
      expect(r.cacheControl, path).toBe("no-store");
      expect(r.ssrLinks.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("private/auth/ephemeral routes & UGC profiles", () => {
  it("handles /r/:code validating room code alphabet without echoing invalid or XSS codes", () => {
    const valid = resolveRouteSeo("/r/k7qx2m", "");
    expect(valid.status).toBe(200);
    expect(valid.robots).toBe("noindex, nofollow");
    expect(valid.cacheControl).toBe("no-store");
    expect(valid.jsonLd).toBeNull();
    expect(valid.canonical).toBe("https://whizard.xyz/r/K7QX2M");
    expect(valid.title).toContain("K7QX2M");

    // '1' is excluded from ROOM_CODE_ALPHABET
    const invalid = resolveRouteSeo("/r/abc123", "");
    expect(invalid.status).toBe(200);
    expect(invalid.robots).toBe("noindex, nofollow");
    expect(invalid.canonical).toBeNull();
    expect(invalid.title).not.toContain("abc123");

    const xss = resolveRouteSeo("/r/%3Cimg%20onerror%3D1%3E", "");
    expect(xss.status).toBe(200);
    expect(xss.canonical).toBeNull();
    expect(xss.title).not.toContain("<img");

    const malformed = resolveRouteSeo("/r/%E0%A4%A", "");
    expect(malformed.status).toBe(200);
    expect(malformed.canonical).toBeNull();
  });

  it("handles all private, auth, admin, and test routes with 200 noindex, nofollow & zero leakage", () => {
    const privatePaths = [
      "/tv",
      "/tv/K7QX2M",
      "/tv/bad123",
      "/dashboard",
      "/account",
      "/settings",
      "/account/settings",
      "/avatar",
      "/friends",
      "/groups/grp_secret",
      "/add/somebody",
      "/tests",
      "/tests/new",
      "/tests/test_secret",
      "/t/test_secret",
      "/staff-invite",
      "/admin",
      "/admin/topics",
      "/admin/topics/bible",
      "/admin/content/animals-1",
      "/banks",
      "/banks/bank_secret/exam",
    ];

    for (const path of privatePaths) {
      const r = resolveRouteSeo(path, "");
      expect(r.status, path).toBe(200);
      expect(r.robots, path).toBe("noindex, nofollow");
      expect(r.cacheControl, path).toBe("no-store");
      expect(r.jsonLd, path).toBeNull();
      expect(r.isHome, path).toBe(false);
      expect(r.title, path).not.toContain("secret");
      expect(r.description, path).not.toContain("secret");
    }

    expect(resolveRouteSeo("/account/settings", "").canonical).toBe("https://whizard.xyz/settings");
  });

  it("never leaks private /banks/:id metadata while showing friendly OG for matching publicBank", () => {
    const privateBank = resolveRouteSeo("/banks/priv_999", "", { publicBank: null });
    expect(privateBank.status).toBe(200);
    expect(privateBank.robots).toBe("noindex, nofollow");
    expect(privateBank.canonical).toBeNull();
    expect(privateBank.title).not.toContain("priv_999");

    const mismatched = resolveRouteSeo("/banks/priv_999", "", {
      publicBank: { id: "pub_1", name: "Public Biology", questionCount: 50 },
    });
    expect(mismatched.canonical).toBeNull();
    expect(mismatched.title).not.toContain("Public Biology");

    const matching = resolveRouteSeo("/banks/pub_1", "", {
      publicBank: {
        id: "pub_1",
        name: "WAEC Biology Revision",
        description: "Past questions for revision",
        questionCount: 50,
      },
    });
    expect(matching.status).toBe(200);
    expect(matching.robots).toBe("noindex, nofollow");
    expect(matching.canonical).toBe("https://whizard.xyz/banks/pub_1");
    expect(matching.title).toContain("WAEC Biology Revision");
    expect(matching.ssrSummary).toContain("50 questions");

    const malformed = resolveRouteSeo("/banks/%E0%A4%A", "");
    expect(malformed.status).toBe(200);
    expect(malformed.canonical).toBeNull();
  });

  it("handles UGC /u/:username with noindex, follow and validates username format strictly", () => {
    const valid = resolveRouteSeo("/u/ada_ng", "");
    expect(valid.status).toBe(200);
    expect(valid.robots).toBe("noindex, follow");
    expect(valid.cacheControl).toBe("no-store");
    expect(valid.jsonLd).toBeNull();
    expect(valid.canonical).toBe("https://whizard.xyz/u/ada_ng");
    expect(valid.title).toContain("@ada_ng");

    const xss = resolveRouteSeo("/u/%3Cscript%3Ealert(1)%3C%2Fscript%3E", "");
    expect(xss.status).toBe(200);
    expect(xss.robots).toBe("noindex, follow");
    expect(xss.canonical).toBeNull();
    expect(xss.title).not.toContain("<script>");

    const malformed = resolveRouteSeo("/u/%E0%A4%A", "");
    expect(malformed.status).toBe(200);
    expect(malformed.robots).toBe("noindex, follow");
    expect(malformed.canonical).toBeNull();
  });
});

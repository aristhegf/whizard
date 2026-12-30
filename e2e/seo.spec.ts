import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SHOTS_DIR = process.env.SEO_SHOTS_DIR ?? "";

function shotPath(name: string): string | null {
  if (!SHOTS_DIR) return null;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  return path.join(SHOTS_DIR, name);
}

test.describe("Whizard SEO & GEO Optimization", () => {
  test.setTimeout(90_000);

  test("serves AI-friendly discovery endpoints (robots.txt, sitemap.xml, llms.txt, llms-full.txt, catalog.json)", async ({
    request,
  }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    for (const bot of [
      "Googlebot",
      "OAI-SearchBot",
      "GPTBot",
      "Claude-SearchBot",
      "ClaudeBot",
      "PerplexityBot",
      "Meta-ExternalAgent",
    ]) {
      expect(robotsText).toContain(`User-agent: ${bot}`);
    }
    expect(robotsText).toContain("Sitemap: https://whizard.xyz/sitemap.xml");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()["content-type"]).toContain("application/xml");
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain("<loc>https://whizard.xyz/</loc>");
    expect(sitemapText).toContain("<loc>https://whizard.xyz/games/sudoku</loc>");
    expect(sitemapText).toContain("<loc>https://whizard.xyz/games/party-and-social</loc>");
    expect(sitemapText).toContain("<loc>https://whizard.xyz/quiz/bible</loc>");
    expect(sitemapText).toContain("<loc>https://whizard.xyz/play-with-friends</loc>");
    expect(sitemapText).toContain("<loc>https://whizard.xyz/study-and-exams</loc>");
    expect(sitemapText).not.toContain("<priority>");
    expect(sitemapText).not.toContain("<changefreq>");
    expect(sitemapText).not.toContain("/admin");

    const llms = await request.get("/llms.txt");
    expect(llms.status()).toBe(200);
    const llmsText = await llms.text();
    expect(llmsText).toContain("Base URL: https://whizard.xyz/");
    expect(llmsText).not.toContain("## Optional");
    expect(llmsText).toContain("/llms-full.txt");
    expect(llmsText).toContain("/catalog.json");

    const llmsFull = await request.get("/llms-full.txt");
    expect(llmsFull.status()).toBe(200);
    expect(await llmsFull.text()).toContain("## Live Quiz Topics");

    const catalogRes = await request.get("/catalog.json");
    expect(catalogRes.status()).toBe(200);
    expect(catalogRes.headers()["access-control-allow-origin"]).toBe("*");
    const catalog = (await catalogRes.json()) as {
      games: unknown[];
      categories: unknown[];
      quizTopics: unknown[];
    };
    expect(catalog.games).toHaveLength(23);
    expect(catalog.categories).toHaveLength(6);
    expect(catalog.quizTopics.length).toBeGreaterThanOrEqual(12);

    // HEAD support check
    const head = await request.head("/sitemap.xml");
    expect(head.status()).toBe(200);
    expect(await head.text()).toBe("");
  });

  test("delivers edge SSR HTML, JSON-LD, headers, 301s, noindex, and true HTTP 404s", async ({
    request,
  }) => {
    const homeRes = await request.get("/");
    expect(homeRes.status()).toBe(200);
    expect(homeRes.headers()["x-content-type-options"]).toBe("nosniff");
    expect(homeRes.headers()["link"]).toContain('rel="alternate"');
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain("VLvC1vmJ0WuOeAe_wmgrN0YQS7K5qXXUxtYlcQNcVD8");
    expect(homeHtml).toContain(
      "With Google sign-in Whizard receives only your name and email address",
    );
    expect(homeHtml).toContain('<script id="whizard-jsonld" type="application/ld+json">');
    expect(homeHtml).not.toContain("aggregateRating");
    expect(homeHtml).not.toContain("SearchAction");

    const og = await request.get("/og/default.jpg");
    expect(og.status()).toBe(200);
    expect(og.headers()["content-type"]).toContain("image/jpeg");

    for (const [from, to] of [
      ["/index.html", "/"],
      ["/organizations", "/organisations"],
      ["/games/logic", "/games/sudoku"],
      ["/games/", "/games"],
    ] as const) {
      const r = await request.get(from, { maxRedirects: 0 });
      expect(r.status(), from).toBe(301);
      expect(r.headers()["location"], from).toBe(to);
    }

    for (const bad of [
      "/does-not-exist",
      "/games/nonexistent",
      "/quiz/nonexistent",
      "/assets/missing.js",
    ]) {
      const r = await request.get(bad);
      expect(r.status(), bad).toBe(404);
      expect(r.headers()["x-robots-tag"], bad).toBe("noindex, nofollow");
    }

    for (const priv of ["/r/ABCDEF", "/admin", "/dashboard", "/banks/private-secret"]) {
      const r = await request.get(priv);
      expect(r.status(), priv).toBe(200);
      expect(r.headers()["x-robots-tag"], priv).toBe("noindex, nofollow");
    }
  });

  test("syncs client head tags, renders crawlable landing pages, preserves landmarks/no-footer, and passes desktop/mobile viewport checks", async ({
    browser,
  }) => {
    const desktop = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      isMobile: false,
      hasTouch: false,
    });
    const page = await desktop.newPage();

    const routes = [
      { path: "/games/sudoku", heading: "Sudoku", shot: "seo-desktop-sudoku.png" },
      { path: "/games/party-and-social", heading: "Party & Social", shot: "seo-desktop-party.png" },
      { path: "/quiz/bible", heading: "Bible Quiz", shot: "seo-desktop-quiz-bible.png" },
      {
        path: "/play-with-friends",
        heading: /Play Multiplayer Games/i,
        shot: "seo-desktop-friends.png",
      },
      { path: "/study-and-exams", heading: /Study/i, shot: null },
      { path: "/does-not-exist", heading: "Page not found", shot: "seo-desktop-404.png" },
    ];

    for (const item of routes) {
      await page.goto(item.path);
      await expect(page.getByRole("heading", { level: 1, name: item.heading })).toBeVisible();
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator('nav[aria-label="Site"]')).toHaveCount(0);
      const title = await page.title();
      expect(title.length).toBeGreaterThan(5);
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(noOverflow, item.path).toBe(true);
      if (item.shot) {
        const out = shotPath(item.shot);
        if (out) await page.screenshot({ path: out });
      }
    }

    // Verify canonical head tag and JSON-LD update cleanly on in-app SPA navigation
    await page.goto("/games/sudoku");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://whizard.xyz/games/sudoku",
    );
    await expect(page.locator("#whizard-jsonld")).toBeAttached();
    const sudokuTitle = await page.title();
    await page
      .getByRole("navigation", { name: "Breadcrumb" })
      .getByRole("link", { name: "Brain Games" })
      .click();
    await expect(page).toHaveURL(/\/games\/brain-games$/);
    await expect(page.getByRole("heading", { level: 1, name: "Brain Games" })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://whizard.xyz/games/brain-games",
    );
    expect(await page.title()).not.toBe(sudokuTitle);
    const jsonLd = await page.locator("#whizard-jsonld").textContent();
    expect(jsonLd).toContain("https://whizard.xyz/games/brain-games");

    await desktop.close();

    // Mobile checks: 390x844 and short 375x667
    for (const vp of [
      { width: 390, height: 844, tag: "390x844" },
      { width: 375, height: 667, tag: "375x667" },
    ]) {
      const mCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const mPage = await mCtx.newPage();
      await mPage.goto("/games/sudoku");
      await expect(mPage.getByRole("heading", { level: 1, name: "Sudoku" })).toBeVisible();
      expect(
        await mPage.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
        vp.tag,
      ).toBe(true);
      const out = shotPath(`seo-mobile-${vp.tag}-sudoku.png`);
      if (out) await mPage.screenshot({ path: out });
      await mCtx.close();
    }
  });
});

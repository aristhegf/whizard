import { CATALOG_GAMES, GAME_GROUPS, GUIDE_PAGES, QUIZ_CATEGORIES } from "@whizard/game-core";
import { OLD_ORIGIN, SITE_ORIGIN, WWW_ORIGIN } from "@whizard/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetBank } from "./bank";
import type { Env } from "./env";
import { renderSeoHtml } from "./seoHtml";
import { forgetSettings } from "./settings";
import { addUser, testDb } from "./testDb";
import { forgetTopics } from "./topics";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const fsModule = "node:fs";
const fs = (await import(fsModule)) as {
  readFileSync(path: URL, encoding: "utf8"): string;
};
const realIndexHtml = fs.readFileSync(
  new URL("../../web/index.html", (import.meta as ImportMeta & { url: string }).url),
  "utf8",
);

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function makeEnv(withAssets = true): Promise<Env> {
  const DB = await testDb();
  const seenAssetPaths: string[] = [];
  const ASSETS = withAssets
    ? ({
        fetch: async (input: RequestInfo | URL) => {
          const reqUrl = new URL(input instanceof Request ? input.url : input.toString());
          seenAssetPaths.push(reqUrl.pathname);
          if (reqUrl.pathname === "/index.html") {
            return new Response(null, { status: 307, headers: { Location: "/" } });
          }
          return new Response(realIndexHtml, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        },
      } as unknown as Fetcher)
    : undefined;
  return Object.assign({ DB, ASSETS } as Env, { _seenAssetPaths: seenAssetPaths });
}

async function req(
  env: Env,
  urlStr: string,
  method: "GET" | "HEAD" | "POST" = "GET",
): Promise<Response> {
  return app.fetch(new Request(urlStr, { method }), env, ctx);
}

describe("Worker edge SEO, discovery endpoints, and host guards", () => {
  beforeEach(() => {
    forgetTopics();
    forgetSettings();
    forgetBank();
  });

  it("redirects www.whizard.xyz and canonical paths in a single 301 hop", async () => {
    const env = await makeEnv();

    const www = await req(env, `${WWW_ORIGIN}/games/sudoku?ref=share`);
    expect(www.status).toBe(301);
    expect(www.headers.get("Location")).toBe(`${SITE_ORIGIN}/games/sudoku?ref=share`);

    for (const [from, to] of [
      ["/index.html", "/"],
      ["/index.html?x=1", "/?x=1"],
      ["/organizations", "/organisations"],
      ["/games/logic", "/games/sudoku"],
      ["/games/", "/games"],
      ["/games/sudoku/", "/games/sudoku"],
    ] as const) {
      const res = await req(env, `${SITE_ORIGIN}${from}`);
      expect(res.status, from).toBe(301);
      expect(res.headers.get("Location"), from).toBe(to);
    }
  });

  it("serves OLD_ORIGIN with HTTP 200, noindex, follow, canonical to whizard.xyz, and crawlable robots.txt", async () => {
    const env = await makeEnv();
    const res = await req(env, `${OLD_ORIGIN}/games/impostor`);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, follow");
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex, follow" />');
    expect(html).toContain('<link rel="canonical" href="https://whizard.xyz/games/impostor" />');

    const robots = await req(env, `${OLD_ORIGIN}/robots.txt`);
    expect(robots.status).toBe(200);
    const body = await robots.text();
    expect(body).toContain("Allow: /");
    expect(body).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
    expect(body).not.toMatch(/^Disallow:\s*\/$/m);
  });

  it("blocks indexing on PR preview hosts with noindex, nofollow and Disallow: /", async () => {
    const env = await makeEnv();
    const previewOrigin = "https://whizard-pr-preview.aristhegf.workers.dev";
    const res = await req(env, `${previewOrigin}/games`);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');

    const robots = await req(env, `${previewOrigin}/robots.txt`);
    expect(robots.status).toBe(200);
    expect(await robots.text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("fetches template shell from '/' never '/index.html' and preserves Google branding on '/'", async () => {
    const env = (await makeEnv()) as Env & { _seenAssetPaths: string[] };
    const res = await req(env, `${SITE_ORIGIN}/`);
    expect(res.status).toBe(200);
    expect(env._seenAssetPaths).toEqual(["/"]);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(res.headers.get("Link")).toBe(
      `<${SITE_ORIGIN}/llms.txt>; rel="alternate"; type="text/markdown"`,
    );

    const html = await res.text();
    expect(html).toContain(
      '<meta name="google-site-verification" content="VLvC1vmJ0WuOeAe_wmgrN0YQS7K5qXXUxtYlcQNcVD8" />',
    );
    expect(html).toContain("With Google sign-in Whizard receives only your name and email address");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('<script id="whizard-jsonld" type="application/ld+json">');
    expect(html).not.toContain("SearchAction");
    expect(html).not.toContain("aggregateRating");
  });

  it("returns true HTTP 404 on unknown routes, invalid slugs, and missing static assets", async () => {
    const env = await makeEnv();
    for (const path of [
      "/does-not-exist",
      "/games/nonexistent-game",
      "/quiz/no-such-topic",
      "/assets/missing-chunk.js",
      "/og/missing.jpg",
    ]) {
      const res = await req(env, `${SITE_ORIGIN}${path}`);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
    }
  });

  it("supports HEAD requests with matching headers and empty body", async () => {
    const env = await makeEnv();
    for (const path of ["/", "/robots.txt", "/sitemap.xml", "/llms.txt", "/catalog.json"]) {
      const res = await req(env, `${SITE_ORIGIN}${path}`, "HEAD");
      expect(res.status, path).toBe(200);
      expect(await res.text(), path).toBe("");
    }
  });

  it("marks private/ephemeral routes noindex, nofollow and never leaks private banks", async () => {
    const env = await makeEnv();
    await addUser(env.DB, "owner1");
    await env.DB.prepare(
      `INSERT INTO user_banks (id, owner_id, name, exam, subject, is_public, created_at, updated_at)
       VALUES ('b_private_99', 'owner1', 'Top Secret Final Exam', 'Midterm', 'Math', 0, 1, 1),
              ('b_public_42', 'owner1', 'WAEC Biology Drill', 'WAEC', 'Biology', 1, 1, 1)`,
    ).run();
    await env.DB.prepare(
      `INSERT INTO user_bank_questions (id, bank_id, position, prompt, choices, explanation, created_at, updated_at)
       VALUES ('q_1', 'b_public_42', 0, 'Cell powerhouse?', '["Mitochondria","Nucleus","Ribosome","Wall"]', 'ATP', 1, 1)`,
    ).run();

    for (const path of ["/r/ABCDEF", "/admin", "/dashboard", "/account", "/banks/b_private_99"]) {
      const res = await req(env, `${SITE_ORIGIN}${path}`);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
      const html = await res.text();
      expect(html).not.toContain("Top Secret Final Exam");
      expect(html).not.toContain("b_private_99");
    }

    const pub = await req(env, `${SITE_ORIGIN}/banks/b_public_42`);
    expect(pub.status).toBe(200);
    expect(pub.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const pubHtml = await pub.text();
    expect(pubHtml).toContain("WAEC Biology Drill");
    expect(pubHtml).toContain("1 questions");
  });

  it("serves AI-friendly /robots.txt, valid /sitemap.xml, v2.1 /llms.txt, /llms-full.txt, and CORS /catalog.json", async () => {
    const env = await makeEnv();

    const robots = await (await req(env, `${SITE_ORIGIN}/robots.txt`)).text();
    for (const bot of [
      "Googlebot",
      "OAI-SearchBot",
      "GPTBot",
      "Claude-SearchBot",
      "ClaudeBot",
      "PerplexityBot",
      "Meta-ExternalAgent",
    ]) {
      expect(robots).toContain(`User-agent: ${bot}`);
    }
    expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);

    const sitemapRes = await req(env, `${SITE_ORIGIN}/sitemap.xml`);
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get("Content-Type")).toContain("application/xml");
    const sitemap = await sitemapRes.text();
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/games/sudoku</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/games/party-and-social</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/quiz/bible</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/play-with-friends</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/study-and-exams</loc>`);
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    expect(sitemap).not.toContain("1970-01-01");
    expect(sitemap).not.toContain("<priority>");
    expect(sitemap).not.toContain("<changefreq>");
    expect(sitemap).not.toContain("/admin");
    expect(sitemap).not.toContain("/games/logic");

    const llms = await (await req(env, `${SITE_ORIGIN}/llms.txt`)).text();
    expect(llms).toContain("# Whizard");
    expect(llms).toContain(`Base URL: ${SITE_ORIGIN}/`);
    expect(llms).not.toContain("## Optional");
    expect(llms).toContain("/llms-full.txt");
    expect(llms).toContain("/catalog.json");

    const llmsFull = await (await req(env, `${SITE_ORIGIN}/llms-full.txt`)).text();
    for (const game of CATALOG_GAMES) {
      expect(llmsFull).toContain(`### ${game.name}`);
    }
    expect(llmsFull).toContain("## Live Quiz Topics");

    const catalogRes = await req(env, `${SITE_ORIGIN}/catalog.json`);
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const catalog = (await catalogRes.json()) as {
      games: unknown[];
      categories: unknown[];
      quizTopics: unknown[];
      guides: unknown[];
    };
    expect(catalog.games).toHaveLength(CATALOG_GAMES.length);
    expect(catalog.categories).toHaveLength(GAME_GROUPS.length - 1);
    expect(catalog.quizTopics.length).toBeGreaterThanOrEqual(QUIZ_CATEGORIES.length);
    expect(catalog.guides).toHaveLength(GUIDE_PAGES.length);
  });

  it("escapes HTML/JSON-LD safely and renders idempotently in renderSeoHtml", () => {
    const once = renderSeoHtml(realIndexHtml, {
      status: 200,
      title: 'Test <script> & "Quote"',
      description: 'Desc "here" <tag>',
      canonical: `${SITE_ORIGIN}/games/sudoku`,
      robots: "index, follow",
      ogType: "website",
      ogImage: `${SITE_ORIGIN}/og/games/sudoku.jpg`,
      ogImageAlt: 'Alt "text" <x>',
      jsonLd: { "@context": "https://schema.org", name: "</script><script>alert(1)</script>" },
      ssrH1: "Sudoku <safe>",
      ssrSummary: "Summary & more",
      ssrSections: [{ heading: "Rules", items: ["One <b>two</b>"] }],
      ssrFaqs: [{ q: "Free?", a: "Yes & always." }],
      ssrLinks: [{ href: "/games", label: "All games" }],
      isHome: false,
      cacheControl: "no-store",
    });
    expect(once).not.toContain("</script><script>alert(1)");
    expect(once).toContain("\\u003c/script\\u003e");
    expect(once).toContain("&lt;script&gt;");
    expect(once).toContain("<h1>Sudoku &lt;safe&gt;</h1>");
    const twice = renderSeoHtml(once, {
      status: 200,
      title: "Second",
      description: "Second desc",
      canonical: `${SITE_ORIGIN}/games`,
      robots: "index, follow",
      ogType: "website",
      ogImage: `${SITE_ORIGIN}/og/default.jpg`,
      ogImageAlt: "Alt",
      jsonLd: null,
      ssrH1: "Games",
      ssrSummary: "All games",
      ssrSections: [],
      ssrFaqs: [],
      ssrLinks: [],
      isHome: false,
      cacheControl: "no-store",
    });
    expect(twice.match(/whizard-seo:start/g)).toHaveLength(1);
    expect(twice).toContain("<title>Second</title>");
  });
});

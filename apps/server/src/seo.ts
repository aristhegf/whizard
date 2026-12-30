import {
  CANONICAL_ORIGIN,
  CATALOG_GAMES,
  GAME_GROUPS,
  GUIDE_PAGES,
  QUIZ_CATEGORIES,
  canonicalUrl,
  resolveRouteSeo,
  topicSeoFor,
  type DynamicSeoContext,
  type RobotsDirective,
} from "@whizard/game-core";
import {
  FREE_PEOPLE,
  MAX_PEOPLE,
  OLD_ORIGIN,
  PEOPLE_STEP,
  PRO_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
  SITE_ORIGIN,
  WWW_ORIGIN,
} from "@whizard/protocol";
import { loadBank } from "./bank";
import type { Env } from "./env";
import { FALLBACK_HTML_SHELL, renderSeoHtml } from "./seoHtml";
import { siteSettings } from "./settings";
import { categoriesPayload } from "./topics";

export type HostPolicy =
  { kind: "www-redirect" } | { kind: "old-origin" } | { kind: "production" } | { kind: "preview" };

/** Classifies the incoming request origin for canonical redirects and robots headers. */
export function hostPolicy(url: URL): HostPolicy {
  if (url.origin === WWW_ORIGIN || url.hostname === "www.whizard.xyz") {
    return { kind: "www-redirect" };
  }
  if (url.origin === OLD_ORIGIN) {
    return { kind: "old-origin" };
  }
  if (
    url.hostname === "whizard.xyz" ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "::1"
  ) {
    return { kind: "production" };
  }
  return { kind: "preview" };
}

const DISCOVERY_PATHS = new Set([
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/catalog.json",
]);

const STATIC_EXT_PATTERN =
  /\.(?:js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|woff|woff2|wasm|webmanifest|mp3|mp4|avif|gif)$/i;

/** Returns true for paths that should resolve to static assets (never SPA HTML fallback). */
export function isStaticAssetPath(pathname: string): boolean {
  if (pathname === "/index.html" || DISCOVERY_PATHS.has(pathname)) return false;
  if (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/art/") ||
    pathname.startsWith("/og/") ||
    pathname.startsWith("/mediapipe/")
  ) {
    return true;
  }
  return STATIC_EXT_PATTERN.test(pathname);
}

const AI_AND_SEARCH_CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "Applebot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "DuckAssistBot",
  "Meta-ExternalAgent",
] as const;

const DISALLOWED_PATHS = [
  "/api/",
  "/r/",
  "/tv",
  "/admin",
  "/account",
  "/dashboard",
  "/settings",
  "/avatar",
  "/friends",
  "/groups/",
  "/add/",
  "/banks",
  "/tests",
  "/t/",
  "/staff-invite",
] as const;

const CORE_SITEMAP_PATHS = [
  "/",
  "/games",
  "/daily",
  "/rooms",
  "/leaderboard",
  "/stats",
  "/organisations",
  "/pricing",
  "/about",
  "/privacy",
] as const;

const DEFAULT_PRICING_CTX = {
  freePeople: FREE_PEOPLE,
  proNgn: PRO_MONTHLY_PRICE_NGN,
  proUsd: PRO_MONTHLY_PRICE_USD,
  peopleStep: PEOPLE_STEP,
  maxPeople: MAX_PEOPLE,
} as const;

type LiveTopicSummary = {
  id: string;
  name: string;
  tagline: string;
  questionCount: number;
};

function applySecurityHeaders(headers: Headers): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

function applyPageHeaders(
  headers: Headers,
  robots: RobotsDirective,
  cacheControl: string,
  isHtml: boolean,
): void {
  applySecurityHeaders(headers);
  headers.set("X-Robots-Tag", robots);
  headers.set("Cache-Control", cacheControl);
  if (isHtml) {
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Link", `<${CANONICAL_ORIGIN}/llms.txt>; rel="alternate"; type="text/markdown"`);
  }
}

function respondBody(request: Request, body: string, status: number, headers: Headers): Response {
  return new Response(request.method === "HEAD" ? null : body, { status, headers });
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function fallbackLiveTopics(): LiveTopicSummary[] {
  return QUIZ_CATEGORIES.map((c) => ({
    id: c.id,
    name: c.name,
    tagline: c.tagline,
    // Non-zero fallback ensures shipped topics stay discoverable if D1 is briefly unreachable.
    questionCount: 1,
  }));
}

async function loadLiveTopics(env: Env): Promise<LiveTopicSummary[]> {
  try {
    const bank = await loadBank(env);
    const { categories } = await categoriesPayload(env, bank);
    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      tagline: cat.tagline,
      questionCount: cat.questions.easy + cat.questions.medium + cat.questions.hard,
    }));
  } catch (error) {
    console.error("Couldn’t load live topics for SEO", error);
    return fallbackLiveTopics();
  }
}

async function loadPublicBank(
  env: Env,
  bankId: string,
): Promise<{ id: string; name: string; description?: string; questionCount: number } | null> {
  try {
    const row = await env.DB.prepare(
      `SELECT id, name, exam, subject,
         (SELECT COUNT(*) FROM user_bank_questions WHERE bank_id = user_banks.id) AS question_count
       FROM user_banks
       WHERE id = ? AND is_public = 1`,
    )
      .bind(bankId)
      .first<{
        id: string;
        name: string;
        exam: string | null;
        subject: string | null;
        question_count: number;
      }>();
    if (!row) return null;
    const labelParts = [row.exam, row.subject].filter((p): p is string => Boolean(p?.trim()));
    return {
      id: row.id,
      name: row.name,
      description:
        labelParts.length > 0 ? `${labelParts.join(" · ")} community question bank.` : undefined,
      questionCount: Number(row.question_count ?? 0),
    };
  } catch (error) {
    console.error("Couldn’t load public bank for SEO", error);
    return null;
  }
}

function needsLiveTopics(pathname: string): boolean {
  const clean = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return (
    clean === "/games/quiz" ||
    clean.startsWith("/quiz/") ||
    clean === "/sitemap.xml" ||
    clean === "/llms.txt" ||
    clean === "/llms-full.txt" ||
    clean === "/catalog.json"
  );
}

/**
 * Loads live D1/site context required for edge SEO resolution without ever leaking private banks.
 */
export async function loadDynamicSeoContext(
  env: Env,
  pathname: string,
): Promise<DynamicSeoContext> {
  const settings = await siteSettings(env).catch(() => ({
    gamesOff: [] as string[],
    topicsOff: [] as string[],
  }));

  const liveTopics = needsLiveTopics(pathname) ? await loadLiveTopics(env) : undefined;

  let publicBank: DynamicSeoContext["publicBank"] = null;
  const clean = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const bankMatch = /^\/banks\/([^/]+)$/.exec(clean);
  if (bankMatch && bankMatch[1]) {
    try {
      const bankId = decodeURIComponent(bankMatch[1]);
      publicBank = await loadPublicBank(env, bankId);
    } catch {
      publicBank = null;
    }
  }

  return {
    gamesOff: settings.gamesOff,
    topicsOff: settings.topicsOff,
    liveTopics,
    publicBank,
    pricing: DEFAULT_PRICING_CTX,
  };
}

/** Handles `GET`/`HEAD` `/robots.txt`, honoring preview blocking vs `OLD_ORIGIN` crawlability. */
export function handleRobotsTxt(request: Request, url: URL): Response {
  const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
  applySecurityHeaders(headers);

  if (hostPolicy(url).kind === "preview") {
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return respondBody(request, "User-agent: *\nDisallow: /\n", 200, headers);
  }

  const lines: string[] = [];
  const rules = ["Allow: /", ...DISALLOWED_PATHS.map((p) => `Disallow: ${p}`)];

  lines.push("User-agent: *", ...rules, "");
  for (const agent of AI_AND_SEARCH_CRAWLERS) {
    lines.push(`User-agent: ${agent}`, ...rules, "");
  }
  lines.push(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`, "");

  headers.set("Cache-Control", "public, max-age=3600");
  return respondBody(request, lines.join("\n"), 200, headers);
}

/** Handles `GET`/`HEAD` `/sitemap.xml` with strictly canonical `200 OK` indexable URLs. */
export async function handleSitemapXml(request: Request, env: Env): Promise<Response> {
  const ctx = await loadDynamicSeoContext(env, "/sitemap.xml");
  const gamesOff = new Set(ctx.gamesOff ?? []);
  const topicsOff = new Set(ctx.topicsOff ?? []);
  const liveTopics = ctx.liveTopics ?? fallbackLiveTopics();

  const seen = new Set<string>();
  const urls: string[] = [];
  const add = (path: string) => {
    const abs = canonicalUrl(path);
    if (!seen.has(abs)) {
      seen.add(abs);
      urls.push(abs);
    }
  };

  for (const path of CORE_SITEMAP_PATHS) add(path);
  for (const group of GAME_GROUPS) {
    if (group.id !== "all") add(group.path);
  }
  for (const game of CATALOG_GAMES) {
    if (!gamesOff.has(game.id)) add(game.landingPath);
  }
  for (const topic of liveTopics) {
    if (!topicsOff.has(topic.id) && topic.questionCount > 0) {
      add(`/quiz/${encodeURIComponent(topic.id)}`);
    }
  }
  for (const guide of GUIDE_PAGES) add(guide.path);

  const lastmod = new Date().toISOString().slice(0, 10);
  const entries = urls
    .map(
      (loc) =>
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
    )
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;

  const headers = new Headers({
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });
  applySecurityHeaders(headers);
  return respondBody(request, xml, 200, headers);
}

/** Handles `GET`/`HEAD` `/llms.txt` (`llmstxt.org` v2.1 compliant; no `## Optional` section). */
export async function handleLlmsTxt(request: Request, env: Env): Promise<Response> {
  const ctx = await loadDynamicSeoContext(env, "/llms.txt");
  const gamesOff = new Set(ctx.gamesOff ?? []);
  const topicsOff = new Set(ctx.topicsOff ?? []);
  const liveTopics = (ctx.liveTopics ?? fallbackLiveTopics()).filter(
    (t) => !topicsOff.has(t.id) && t.questionCount > 0,
  );
  const games = CATALOG_GAMES.filter((g) => !gamesOff.has(g.id));
  const categories = GAME_GROUPS.filter((g) => g.id !== "all");

  const lines: string[] = [
    "# Whizard",
    "",
    "> Whizard is a free live multiplayer party-games, brain games, puzzles, and trivia quiz platform played directly in the browser. Friends, families, couples, classrooms, churches, and teams join one room by link, code, or QR with zero downloads or sign-up required.",
    "",
    `Base URL: ${CANONICAL_ORIGIN}/`,
    "",
    "## Core Pages",
    `- [Home](${CANONICAL_ORIGIN}/): Overview of Whizard live multiplayer party games and quizzes.`,
    `- [All Games](${CANONICAL_ORIGIN}/games): Browse all ${games.length} live games and quiz topics by category.`,
    `- [Daily Emoji Challenge](${CANONICAL_ORIGIN}/daily): Five fresh emoji puzzles every day.`,
    `- [Open Public Rooms](${CANONICAL_ORIGIN}/rooms): Join live public Whizard game rooms right now.`,
    `- [Leaderboard](${CANONICAL_ORIGIN}/leaderboard): Top players across Whizard.`,
    `- [Community Stats](${CANONICAL_ORIGIN}/stats): Most-played games, quiz topics, and live stats.`,
    `- [For Schools, Churches & Teams](${CANONICAL_ORIGIN}/organisations): Run big-room game nights, quizzes, and tests by link.`,
    `- [Pricing](${CANONICAL_ORIGIN}/pricing): Free up to ${FREE_PEOPLE} people; Pro from $${PRO_MONTHLY_PRICE_USD}/month (₦${PRO_MONTHLY_PRICE_NGN.toLocaleString("en-US")}/month) per ${PEOPLE_STEP} people up to ${MAX_PEOPLE}.`,
    `- [About Whizard](${CANONICAL_ORIGIN}/about): How Whizard works and why it exists.`,
    `- [Privacy Policy](${CANONICAL_ORIGIN}/privacy): Plain-language data and privacy policy.`,
    "",
    "## Game Categories",
    ...categories.map(
      (group) => `- [${group.label}](${CANONICAL_ORIGIN}${group.path}): ${group.seoDescription}`,
    ),
    "",
    "## Live Games",
    ...games.map(
      (game) =>
        `- [${game.name}](${CANONICAL_ORIGIN}${game.landingPath}): ${game.description} (${game.players})`,
    ),
    "",
    "## Live Quiz Topics",
    ...liveTopics.map(
      (topic) =>
        `- [${topic.name} Quiz](${CANONICAL_ORIGIN}/quiz/${encodeURIComponent(topic.id)}): ${topic.tagline} (${topic.questionCount} questions)`,
    ),
    "",
    "## Guides",
    ...GUIDE_PAGES.map(
      (guide) => `- [${guide.title}](${CANONICAL_ORIGIN}${guide.path}): ${guide.seoDescription}`,
    ),
    "",
    "## Machine-Readable Resources",
    `- [Full Knowledge Base (llms-full.txt)](${CANONICAL_ORIGIN}/llms-full.txt): Complete rules, modes, player counts, FAQs, and pricing in one markdown file.`,
    `- [Structured Catalog JSON](${CANONICAL_ORIGIN}/catalog.json): Read-only JSON catalog of all games, categories, live quiz topics, guides, and pricing.`,
    `- [XML Sitemap](${CANONICAL_ORIGIN}/sitemap.xml): Canonical indexable URLs for search engines.`,
    "",
  ];

  const headers = new Headers({
    "Content-Type": "text/markdown; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });
  applySecurityHeaders(headers);
  return respondBody(request, lines.join("\n"), 200, headers);
}

/** Handles `GET`/`HEAD` `/llms-full.txt`: self-contained knowledge base for AI answer engines. */
export async function handleLlmsFullTxt(request: Request, env: Env): Promise<Response> {
  const ctx = await loadDynamicSeoContext(env, "/llms-full.txt");
  const gamesOff = new Set(ctx.gamesOff ?? []);
  const topicsOff = new Set(ctx.topicsOff ?? []);
  const liveTopics = (ctx.liveTopics ?? fallbackLiveTopics()).filter(
    (t) => !topicsOff.has(t.id) && t.questionCount > 0,
  );
  const games = CATALOG_GAMES.filter((g) => !gamesOff.has(g.id));
  const categories = GAME_GROUPS.filter((g) => g.id !== "all");

  const lines: string[] = [
    "# Whizard — Complete Knowledge Base",
    "",
    `Canonical URL: ${CANONICAL_ORIGIN}/`,
    "",
    "Whizard is a free live multiplayer party-games, brain games, puzzles, and trivia quiz platform played in any desktop or mobile browser. No app download or sign-up is required to play: create a room, share the link, 6-character code, or QR code, and everyone plays together with live scores. Optional accounts use passwordless passkeys or Sign in with Google to save stats, favourites, friends, study groups, and custom question banks.",
    "",
    "## Pricing & Capacity",
    `- **Free plan:** $0 — up to ${FREE_PEOPLE} players per live room or test link, all ${games.length} games, all live quiz topics, Daily Emoji Challenge, TV Mode, and community question banks.`,
    `- **Pro plan:** $${PRO_MONTHLY_PRICE_USD}/month (₦${PRO_MONTHLY_PRICE_NGN.toLocaleString("en-US")}/month) per ${PEOPLE_STEP} people, scaling up to ${MAX_PEOPLE} people. Adds custom round limits, Word/CSV/text question bank bulk import, and large-group rooms and tests. No auto-renewal; pay one month at a time.`,
    `- **Players never pay:** Anyone joining a host's room or taking a test link joins free without an account.`,
    "",
    "## Categories",
    ...categories.flatMap((group) => [
      `### ${group.label}`,
      `URL: ${CANONICAL_ORIGIN}${group.path}`,
      group.intro,
      "",
    ]),
    "## Games",
    ...games.flatMap((game) => {
      const cat = GAME_GROUPS.find((g) => g.id === game.groups[0])?.label ?? game.groups[0];
      return [
        `### ${game.name}`,
        `- URL: ${CANONICAL_ORIGIN}${game.landingPath}`,
        `- Category: ${cat}`,
        `- Players: ${game.players}`,
        `- Modes: ${game.modes.join(", ")}`,
        `- Summary: ${game.longSummary}`,
        `- Content: ${game.contentSummary}`,
        `- Great for: ${game.greatFor.join(", ")}`,
        "- How to play:",
        ...game.howToPlay.map((step, i) => `  ${i + 1}. ${step}`),
        ...(game.faqs.length > 0
          ? ["- FAQs:", ...game.faqs.map((faq) => `  - **${faq.q}** ${faq.a}`)]
          : []),
        "",
      ];
    }),
    "## Live Quiz Topics",
    ...liveTopics.flatMap((topic) => {
      const seo = topicSeoFor(topic);
      return [
        `### ${topic.name} Quiz`,
        `- URL: ${CANONICAL_ORIGIN}/quiz/${encodeURIComponent(topic.id)}`,
        `- Questions: ${topic.questionCount}`,
        `- Summary: ${seo.longSummary}`,
        `- Covers: ${seo.covers.join(", ")}`,
        "",
      ];
    }),
    "## Guides",
    ...GUIDE_PAGES.flatMap((guide) => [
      `### ${guide.title}`,
      `- URL: ${CANONICAL_ORIGIN}${guide.path}`,
      guide.intro,
      ...guide.faqs.map((faq) => `- **${faq.q}** ${faq.a}`),
      "",
    ]),
  ];

  const headers = new Headers({
    "Content-Type": "text/markdown; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });
  applySecurityHeaders(headers);
  return respondBody(request, lines.join("\n"), 200, headers);
}

/** Handles `GET`/`HEAD` `/catalog.json`: public read-only JSON catalog with open CORS. */
export async function handleCatalogJson(request: Request, env: Env): Promise<Response> {
  const ctx = await loadDynamicSeoContext(env, "/catalog.json");
  const gamesOff = new Set(ctx.gamesOff ?? []);
  const topicsOff = new Set(ctx.topicsOff ?? []);
  const liveTopics = (ctx.liveTopics ?? fallbackLiveTopics()).filter(
    (t) => !topicsOff.has(t.id) && t.questionCount > 0,
  );
  const games = CATALOG_GAMES.filter((g) => !gamesOff.has(g.id));
  const categories = GAME_GROUPS.filter((g) => g.id !== "all");

  const payload = {
    site: {
      name: "Whizard",
      url: `${CANONICAL_ORIGIN}/`,
      description:
        "Free live multiplayer party games, brain games, puzzles, and trivia quizzes played in any browser with no sign-up required.",
      freeToPlay: true,
      signUpRequired: false,
    },
    generatedAt: new Date().toISOString(),
    pricing: DEFAULT_PRICING_CTX,
    categories: categories.map((group) => ({
      id: group.id,
      slug: group.slug,
      label: group.label,
      url: canonicalUrl(group.path),
      description: group.seoDescription,
    })),
    games: games.map((game) => ({
      id: game.id,
      slug: game.slug,
      name: game.name,
      category: game.groups[0],
      players: game.players,
      description: game.description,
      url: canonicalUrl(game.landingPath),
      ogImage: canonicalUrl(game.ogImage),
      modes: game.modes,
      greatFor: game.greatFor,
    })),
    quizTopics: liveTopics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      tagline: topic.tagline,
      questionCount: topic.questionCount,
      url: canonicalUrl(`/quiz/${encodeURIComponent(topic.id)}`),
    })),
    guides: GUIDE_PAGES.map((guide) => ({
      slug: guide.slug,
      title: guide.title,
      description: guide.seoDescription,
      url: canonicalUrl(guide.path),
    })),
    endpoints: {
      robots: `${CANONICAL_ORIGIN}/robots.txt`,
      sitemap: `${CANONICAL_ORIGIN}/sitemap.xml`,
      llms: `${CANONICAL_ORIGIN}/llms.txt`,
      llmsFull: `${CANONICAL_ORIGIN}/llms-full.txt`,
      catalog: `${CANONICAL_ORIGIN}/catalog.json`,
    },
  };

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });
  applySecurityHeaders(headers);
  return respondBody(request, JSON.stringify(payload, null, 2), 200, headers);
}

async function fetchHtmlTemplate(env: Env, url: URL): Promise<string> {
  if (!env.ASSETS) return FALLBACK_HTML_SHELL;
  try {
    // Always fetch "/" rather than "/index.html" to avoid Cloudflare asset-worker 307 redirect loops.
    const assetRes = await env.ASSETS.fetch(
      new Request(new URL("/", url), {
        method: "GET",
        headers: { Accept: "text/html" },
      }),
    );
    if (!assetRes.ok) return FALLBACK_HTML_SHELL;
    const text = await assetRes.text();
    return text.includes('<div id="root">') ? text : FALLBACK_HTML_SHELL;
  } catch (error) {
    console.error("Couldn’t fetch HTML shell from ASSETS", error);
    return FALLBACK_HTML_SHELL;
  }
}

/** Handles all non-API, non-discovery page requests with edge SSR, 301s, host guards, and true 404s. */
export async function handlePageRequest(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
    applySecurityHeaders(headers);
    return new Response("Method Not Allowed", { status: 405, headers });
  }

  const policy = hostPolicy(url);
  if (policy.kind === "www-redirect") {
    const headers = new Headers({
      Location: `${SITE_ORIGIN}${url.pathname}${url.search}`,
      "Cache-Control": "public, max-age=3600",
    });
    applySecurityHeaders(headers);
    return new Response(null, { status: 301, headers });
  }

  if (isStaticAssetPath(url.pathname)) {
    const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
    applyPageHeaders(headers, "noindex, nofollow", "no-store", false);
    return respondBody(request, "Not found", 404, headers);
  }

  const ctx = await loadDynamicSeoContext(env, url.pathname);
  const resolved = resolveRouteSeo(url.pathname, url.search, ctx);

  if (resolved.status === 301 && resolved.redirectTo) {
    const headers = new Headers({
      Location: resolved.redirectTo,
      "Cache-Control": resolved.cacheControl,
    });
    applySecurityHeaders(headers);
    return new Response(null, { status: 301, headers });
  }

  const effectiveRobots: RobotsDirective =
    policy.kind === "preview"
      ? "noindex, nofollow"
      : policy.kind === "old-origin"
        ? resolved.robots.startsWith("index")
          ? "noindex, follow"
          : resolved.robots
        : resolved.robots;

  const template = await fetchHtmlTemplate(env, url);
  const html = renderSeoHtml(template, resolved, { robotsOverride: effectiveRobots });
  const headers = new Headers();
  applyPageHeaders(headers, effectiveRobots, resolved.cacheControl, true);
  return respondBody(request, html, resolved.status, headers);
}

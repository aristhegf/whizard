import {
  CATALOG_GAMES,
  GAME_GROUPS,
  gameByAliasSlug,
  gameBySlug,
  groupById,
  groupBySlug,
  guideBySlug,
  topicSeoFor,
  type CatalogGameDef,
  type GameGroupDef,
  type GuidePageDef,
  type QuizTopicSeoDef,
  type SeoFaq,
} from "./catalog";
import { QUIZ_CATEGORIES, topicIdSchema } from "./games/quiz/settings";
import { gameModule } from "./games/registry";
import { MAX_PLAYERS, MAX_ROOM_PEOPLE } from "./room";
import { normalizeRoomCode } from "./roomCode";

export const CANONICAL_ORIGIN = "https://whizard.xyz";
export const DEFAULT_OG_IMAGE = "/og/default.jpg";

/**
 * Mirrors `@whizard/protocol` `plans.ts` defaults without creating a workspace dependency.
 * Callers in `apps/server` and `apps/web` may override via `DynamicSeoContext.pricing`.
 */
export const DEFAULT_PRICING = {
  freePeople: 20,
  proNgn: 5000,
  proUsd: 5,
  peopleStep: 50,
  maxPeople: 500,
} as const;

export type RobotsDirective =
  | "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
  | "index, follow"
  | "noindex, follow"
  | "noindex, nofollow";

const INDEX_RICH: RobotsDirective =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
const INDEX_PLAIN: RobotsDirective = "index, follow";
const NOINDEX_FOLLOW: RobotsDirective = "noindex, follow";
const NOINDEX_NOFOLLOW: RobotsDirective = "noindex, nofollow";

const CACHE_PUBLIC = "public, max-age=0, s-maxage=300, stale-while-revalidate=3600";
const CACHE_REDIRECT = "public, max-age=3600";
const CACHE_NO_STORE = "no-store";

const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;
const ADMIN_PATH_PATTERN = /^\/admin(?:\/([a-z-]+)(?:\/([a-z0-9_-]+))?)?$/;

export interface DynamicSeoContext {
  readonly liveTopics?: readonly {
    id: string;
    name: string;
    tagline: string;
    questionCount: number;
  }[];
  readonly gamesOff?: readonly string[];
  readonly topicsOff?: readonly string[];
  readonly publicBank?: {
    id: string;
    name: string;
    description?: string;
    questionCount: number;
  } | null;
  readonly pricing?: {
    freePeople: number;
    proNgn: number;
    proUsd: number;
    peopleStep: number;
    maxPeople: number;
  };
}

export interface SsrSection {
  readonly heading: string;
  readonly items: readonly string[];
  readonly links?: readonly { href: string; label: string }[];
}

export interface SsrLink {
  readonly href: string;
  readonly label: string;
}

export interface ResolvedRouteSeo {
  readonly status: 200 | 301 | 404;
  readonly redirectTo?: string;
  readonly title: string;
  readonly description: string;
  readonly canonical: string | null;
  readonly robots: RobotsDirective;
  readonly ogType: "website" | "article";
  readonly ogImage: string;
  readonly ogImageAlt: string;
  readonly jsonLd: Record<string, unknown> | null;
  readonly ssrH1: string;
  readonly ssrSummary: string;
  readonly ssrSections: readonly SsrSection[];
  readonly ssrFaqs: readonly SeoFaq[];
  readonly ssrLinks: readonly SsrLink[];
  /** True ONLY on `/` so M2 preserves Google Sign-In branding disclosure verbatim in `#root`. */
  readonly isHome: boolean;
  readonly cacheControl: string;
}

export interface JsonLdBreadcrumbItem {
  readonly name: string;
  readonly url: string;
}

export interface JsonLdListItem {
  readonly name: string;
  readonly url: string;
}

export interface JsonLdOffer {
  readonly name: string;
  readonly price: string;
  readonly priceCurrency: "USD" | "NGN";
  readonly description: string;
  readonly url: string;
}

export interface JsonLdPageSpec {
  readonly pageType: "WebPage" | "CollectionPage" | "AboutPage";
  readonly canonical: string;
  readonly title: string;
  readonly description: string;
  readonly ogImage: string;
  readonly includeWebSite?: boolean;
  readonly includeOrganization?: boolean;
  readonly breadcrumbs?: readonly JsonLdBreadcrumbItem[];
  readonly itemList?: readonly JsonLdListItem[];
  readonly faqs?: readonly SeoFaq[];
  readonly game?: {
    readonly name: string;
    readonly url: string;
    readonly description: string;
    readonly image: string;
    readonly genre: string;
    readonly minPlayers: number;
    readonly maxPlayers: number;
  };
  readonly quizTopic?: {
    readonly name: string;
    readonly url: string;
    readonly description: string;
    readonly about: string;
    readonly image: string;
  };
  readonly webApp?: {
    readonly idFragment: string;
    readonly name: string;
    readonly url: string;
    readonly applicationCategory: "GameApplication" | "EducationalApplication";
    readonly offers: readonly JsonLdOffer[];
  };
}

/** Builds an absolute canonical URL on `https://whizard.xyz`. */
export function canonicalUrl(path: string): string {
  if (path.startsWith(CANONICAL_ORIGIN)) return path;
  if (!path || path === "/") return `${CANONICAL_ORIGIN}/`;
  return `${CANONICAL_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

function absoluteOgUrl(ogPath: string): string {
  return canonicalUrl(ogPath || DEFAULT_OG_IMAGE);
}

function safeDecodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function sanitizeText(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? " " : (value[i] ?? "");
  }
  return out.replace(/\s+/g, " ").trim();
}

function normalizeSearch(search: string | undefined): string {
  if (!search) return "";
  return search.startsWith("?") ? search : `?${search}`;
}

/**
 * Exact verbatim 6 FAQs rendered by `apps/web/src/pages/PricingPage.tsx` so `FAQPage` JSON-LD
 * and SSR HTML strictly match the visible DOM.
 */
function pricingFaqs(): readonly SeoFaq[] {
  return [
    {
      q: "Do my friends need to pay?",
      a: "No. Anyone in your room or taking your test joins free, with or without an account.",
    },
    {
      q: "What files can I import?",
      a: "Word documents (.docx and .doc), CSV files and plain text.",
    },
    {
      q: "Do I need an account for Pro?",
      a: "Yes. Pro belongs to your account, so sign in first. Playing never needs one.",
    },
    {
      q: "Which games work in a big room?",
      a: `Quiz, Word Rush, Emoji Decoder and Spot It take everyone, except in Elimination. Other games take up to ${MAX_PLAYERS}, and everyone else in the room watches. The biggest live room is ${MAX_ROOM_PEOPLE} people; a test can take more.`,
    },
    {
      q: "What if my group grows?",
      a: "Pick a bigger size any time. What’s left of the month you paid for counts towards it.",
    },
    {
      q: "Does it renew by itself?",
      a: "No. You pay for one month at a time, and nothing is charged unless you pay again.",
    },
  ];
}

function organizationNode(): Record<string, unknown> {
  return {
    "@type": "Organization",
    "@id": `${CANONICAL_ORIGIN}/#organization`,
    name: "Whizard",
    url: `${CANONICAL_ORIGIN}/`,
    description:
      "Free live multiplayer party games, brain games, puzzles, and trivia quizzes played in any browser with friends, families, schools, churches, and teams.",
    logo: {
      "@type": "ImageObject",
      "@id": `${CANONICAL_ORIGIN}/#logo`,
      url: `${CANONICAL_ORIGIN}/icon-512.png`,
      width: 512,
      height: 512,
    },
    sameAs: ["https://github.com/aristhegf/whizard"],
  };
}

function webSiteNode(): Record<string, unknown> {
  // Schema.org v30.1 / 2026 compliance: intentionally omits retired SearchAction.
  return {
    "@type": "WebSite",
    "@id": `${CANONICAL_ORIGIN}/#website`,
    url: `${CANONICAL_ORIGIN}/`,
    name: "Whizard",
    alternateName: "Whizard Games",
    inLanguage: "en",
    publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
  };
}

/**
 * Builds a connected Schema.org v30.1 `@graph` object with stable `@id`s.
 * Emits zero fake ratings/reviews and zero retired types (`HowTo`, `CourseInfo`, `SearchAction`, etc.).
 */
export function buildJsonLdGraph(spec: JsonLdPageSpec): Record<string, unknown> {
  const graph: Record<string, unknown>[] = [];

  if (spec.includeOrganization) {
    graph.push(organizationNode());
  }

  if (spec.includeWebSite) {
    graph.push(webSiteNode());
  }

  const pageId = `${spec.canonical}#webpage`;
  const breadcrumbId =
    spec.breadcrumbs && spec.breadcrumbs.length >= 2 ? `${spec.canonical}#breadcrumb` : undefined;
  const listId = spec.itemList && spec.itemList.length > 0 ? `${spec.canonical}#list` : undefined;

  const pageNode: Record<string, unknown> = {
    "@type": spec.pageType,
    "@id": pageId,
    url: spec.canonical,
    name: spec.title,
    description: spec.description,
    inLanguage: "en",
    isPartOf: { "@id": `${CANONICAL_ORIGIN}/#website` },
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: spec.ogImage,
      width: 1200,
      height: 630,
    },
  };

  if (breadcrumbId) {
    pageNode["breadcrumb"] = { "@id": breadcrumbId };
  }
  if (spec.pageType === "CollectionPage" && listId) {
    pageNode["mainEntity"] = { "@id": listId };
  } else if (spec.game) {
    pageNode["mainEntity"] = { "@id": `${spec.canonical}#game` };
  } else if (spec.quizTopic) {
    pageNode["mainEntity"] = { "@id": `${spec.canonical}#quiz` };
  } else if (spec.pageType === "AboutPage") {
    pageNode["mainEntity"] = { "@id": `${CANONICAL_ORIGIN}/#organization` };
  }

  graph.push(pageNode);

  if (spec.webApp) {
    graph.push({
      "@type": "WebApplication",
      "@id": `${spec.canonical}#${spec.webApp.idFragment}`,
      name: spec.webApp.name,
      url: spec.webApp.url,
      applicationCategory: spec.webApp.applicationCategory,
      operatingSystem: "Any (Web Browser)",
      inLanguage: "en",
      isAccessibleForFree: true,
      publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
      offers:
        spec.webApp.offers.length === 1
          ? {
              "@type": "Offer",
              name: spec.webApp.offers[0]?.name,
              price: spec.webApp.offers[0]?.price,
              priceCurrency: spec.webApp.offers[0]?.priceCurrency,
              description: spec.webApp.offers[0]?.description,
              availability: "https://schema.org/InStock",
              url: spec.webApp.offers[0]?.url,
            }
          : spec.webApp.offers.map((offer) => ({
              "@type": "Offer",
              name: offer.name,
              price: offer.price,
              priceCurrency: offer.priceCurrency,
              description: offer.description,
              availability: "https://schema.org/InStock",
              url: offer.url,
            })),
    });
  }

  if (spec.game) {
    graph.push({
      "@type": ["VideoGame", "WebApplication"],
      "@id": `${spec.canonical}#game`,
      name: spec.game.name,
      url: spec.game.url,
      description: spec.game.description,
      image: spec.game.image,
      inLanguage: "en",
      genre: spec.game.genre,
      gamePlatform: "Web Browser",
      applicationCategory: "GameApplication",
      operatingSystem: "Any (Web Browser)",
      playMode: spec.game.minPlayers === 1 ? ["SinglePlayer", "MultiPlayer"] : ["MultiPlayer"],
      numberOfPlayers: {
        "@type": "QuantitativeValue",
        minValue: spec.game.minPlayers,
        maxValue: spec.game.maxPlayers,
      },
      isAccessibleForFree: true,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: spec.game.url,
      },
      publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
    });
  }

  if (spec.quizTopic) {
    graph.push({
      "@type": ["Quiz", "LearningResource"],
      "@id": `${spec.canonical}#quiz`,
      name: spec.quizTopic.name,
      url: spec.quizTopic.url,
      description: spec.quizTopic.description,
      about: spec.quizTopic.about,
      educationalUse: "Practice and live trivia",
      isAccessibleForFree: true,
      inLanguage: "en",
      image: spec.quizTopic.image,
      publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
    });
  }

  if (listId && spec.itemList) {
    graph.push({
      "@type": "ItemList",
      "@id": listId,
      itemListOrder: "https://schema.org/ItemListOrderAscending",
      numberOfItems: spec.itemList.length,
      itemListElement: spec.itemList.map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: item.name,
        url: item.url,
      })),
    });
  }

  if (breadcrumbId && spec.breadcrumbs) {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": breadcrumbId,
      itemListElement: spec.breadcrumbs.map((crumb, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: crumb.name,
        item: crumb.url,
      })),
    });
  }

  if (spec.faqs && spec.faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${spec.canonical}#faq`,
      mainEntity: spec.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.a,
        },
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

/**
 * Serializes a JSON-LD graph safely for `<script type="application/ld+json">` injection,
 * escaping `<`, `>`, U+2028, and U+2029 so untrusted text can never break out of `<script>`.
 */
export function serializeJsonLd(graph: Record<string, unknown>): string {
  return JSON.stringify(graph)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function enabledGames(ctx?: DynamicSeoContext): readonly CatalogGameDef[] {
  if (!ctx?.gamesOff || ctx.gamesOff.length === 0) return CATALOG_GAMES;
  const off = new Set(ctx.gamesOff);
  return CATALOG_GAMES.filter((game) => !off.has(game.id));
}

function playableTopics(ctx?: DynamicSeoContext): readonly QuizTopicSeoDef[] {
  const off = new Set(ctx?.topicsOff ?? []);
  if (ctx?.liveTopics !== undefined) {
    return ctx.liveTopics
      .filter((topic) => topic.questionCount > 0 && !off.has(topic.id))
      .map((topic) => topicSeoFor(topic));
  }
  return QUIZ_CATEGORIES.filter((topic) => !off.has(topic.id)).map((topic) =>
    topicSeoFor({
      id: topic.id,
      name: topic.name,
      tagline: topic.tagline,
      questionCount: topic.id === "bible" ? 510 : 180,
    }),
  );
}

function pricingOffers(
  pricing: NonNullable<DynamicSeoContext["pricing"]>,
  url: string,
): readonly JsonLdOffer[] {
  const maxLivePro = Math.min(pricing.peopleStep, MAX_ROOM_PEOPLE);
  return [
    {
      name: "Whizard Free",
      price: "0",
      priceCurrency: "USD",
      description: `All 23 games, rooms of up to ${MAX_PLAYERS}, quiz topics, community banks, solo practice, and Tests by Link for up to ${pricing.freePeople} people.`,
      url,
    },
    {
      name: `Whizard Pro (${pricing.peopleStep} people, USD)`,
      price: String(pricing.proUsd),
      priceCurrency: "USD",
      description: `One-month pass (non-renewing) with custom question banks, Word/CSV/text import, spreadsheets, Tests by Link up to ${pricing.peopleStep} people (scalable to ${pricing.maxPeople}), and live rooms up to ${maxLivePro} (scalable to ${MAX_ROOM_PEOPLE}).`,
      url,
    },
    {
      name: `Whizard Pro (${pricing.peopleStep} people, NGN)`,
      price: String(pricing.proNgn),
      priceCurrency: "NGN",
      description: `One-month pass (non-renewing) in NGN with custom question banks, Word/CSV/text import, spreadsheets, Tests by Link up to ${pricing.peopleStep} people (scalable to ${pricing.maxPeople}), and live rooms up to ${maxLivePro} (scalable to ${MAX_ROOM_PEOPLE}).`,
      url,
    },
  ];
}

function redirectResult(redirectTo: string, canonical: string | null): ResolvedRouteSeo {
  return {
    status: 301,
    redirectTo,
    title: "Redirecting | Whizard",
    description: "Redirecting to the canonical Whizard page.",
    canonical,
    robots: NOINDEX_NOFOLLOW,
    ogType: "website",
    ogImage: absoluteOgUrl(DEFAULT_OG_IMAGE),
    ogImageAlt: "Whizard — Free Multiplayer Party Games & Quizzes",
    jsonLd: null,
    ssrH1: "Redirecting",
    ssrSummary: "This page has moved to its canonical address on Whizard.",
    ssrSections: [],
    ssrFaqs: [],
    ssrLinks: [{ href: redirectTo, label: "Continue to destination" }],
    isHome: false,
    cacheControl: CACHE_REDIRECT,
  };
}

function notFoundResult(): ResolvedRouteSeo {
  return {
    status: 404,
    title: "Page Not Found | Whizard",
    description:
      "We couldn’t find that page on Whizard. Explore 23 free multiplayer party games, trivia quizzes, and today’s Daily Emoji Challenge.",
    canonical: null,
    robots: NOINDEX_NOFOLLOW,
    ogType: "website",
    ogImage: absoluteOgUrl(DEFAULT_OG_IMAGE),
    ogImageAlt: "Whizard — Free Multiplayer Party Games & Quizzes",
    jsonLd: null,
    ssrH1: "Page not found",
    ssrSummary:
      "That Whizard page doesn’t exist or is no longer available. Jump back into a game or browse all 23 live browser games below.",
    ssrSections: [
      {
        heading: "Popular places to play",
        items: [
          "Browse all 23 free multiplayer games with no sign-up",
          "Pick from 12+ live trivia quiz topics",
          "Solve today’s 5 Daily Emoji Challenge puzzles",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/", label: "Whizard home" },
      { href: "/games", label: "All 23 games" },
      { href: "/games/quiz", label: "Quiz topics" },
      { href: "/daily", label: "Daily Emoji Challenge" },
    ],
    isHome: false,
    cacheControl: CACHE_NO_STORE,
  };
}

function privateRouteResult(opts: {
  title: string;
  description: string;
  canonical: string | null;
  robots?: RobotsDirective;
  ssrH1: string;
  ssrSummary: string;
  ogImage?: string;
  ogImageAlt?: string;
  ssrLinks?: readonly SsrLink[];
}): ResolvedRouteSeo {
  return {
    status: 200,
    title: opts.title,
    description: opts.description,
    canonical: opts.canonical,
    robots: opts.robots ?? NOINDEX_NOFOLLOW,
    ogType: "website",
    ogImage: absoluteOgUrl(opts.ogImage ?? DEFAULT_OG_IMAGE),
    ogImageAlt: opts.ogImageAlt ?? "Whizard — Free Multiplayer Party Games & Quizzes",
    jsonLd: null,
    ssrH1: opts.ssrH1,
    ssrSummary: opts.ssrSummary,
    ssrSections: [],
    ssrFaqs: [],
    ssrLinks: opts.ssrLinks ?? [
      { href: "/games", label: "Browse all games" },
      { href: "/", label: "Whizard home" },
    ],
    isHome: false,
    cacheControl: CACHE_NO_STORE,
  };
}

function resolveHome(ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const canonical = canonicalUrl("/");
  const title = "Whizard — Free Multiplayer Party Games & Quizzes Online";
  const description =
    "Play 23 free multiplayer party games and quizzes online with friends — Bible, Quran, trivia, Sudoku, Impostor, Draw & Guess. Join by link or QR, no sign-up.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);
  const activeGames = enabledGames(ctx);
  const categoryLinks = GAME_GROUPS.filter((g) => g.slug !== null).map((g) => ({
    href: g.path,
    label: g.label,
  }));

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard — 23 Free Multiplayer Party Games & Quizzes",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      includeWebSite: true,
      webApp: {
        idFragment: "app",
        name: "Whizard",
        url: canonical,
        applicationCategory: "GameApplication",
        offers: [
          {
            name: "Whizard Free",
            price: "0",
            priceCurrency: "USD",
            description:
              "All 23 browser multiplayer games, 12+ quiz topics, and rooms of up to 20 players free with no sign-up.",
            url: canonical,
          },
        ],
      },
    }),
    ssrH1: "Games are better together",
    ssrSummary:
      "Quick games for friends, family and couples. Share a code and play at once — 23 free browser party games, brain games, puzzles, and trivia quizzes with no sign-up required.",
    ssrSections: [
      {
        heading: "How it works",
        items: ["Pick a game", "Share the code or QR", "Everyone plays at once"],
      },
      {
        heading: "Pick a game",
        items: activeGames.slice(0, 8).map((g) => `${g.name} — ${g.description} (${g.players})`),
        links: activeGames.slice(0, 8).map((g) => ({ href: g.landingPath, label: g.name })),
      },
      {
        heading: "Browse by category",
        items: GAME_GROUPS.filter((g) => g.slug !== null).map((g) => g.label),
        links: categoryLinks,
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/games", label: "Play now" },
      { href: "/games/quiz", label: "Quiz topics" },
      { href: "/daily", label: "Daily Emoji Challenge" },
      { href: "/play-with-friends", label: "Play with friends guide" },
      { href: "/study-and-exams", label: "Study tools & exams" },
      { href: "/pricing", label: "Pricing" },
      { href: "/about", label: "About Whizard" },
      { href: "/privacy", label: "Privacy policy" },
    ],
    isHome: true,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveAllGames(robots: RobotsDirective, ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const allGroup = groupById("all")!;
  const canonical = canonicalUrl("/games");
  const ogImage = absoluteOgUrl(allGroup.ogImage);
  const activeGames = enabledGames(ctx);
  const categoryLinks = GAME_GROUPS.filter((g) => g.slug !== null).map((g) => ({
    href: g.path,
    label: g.label,
  }));

  return {
    status: 200,
    title: allGroup.seoTitle,
    description: allGroup.seoDescription,
    canonical,
    robots,
    ogType: "website",
    ogImage,
    ogImageAlt: "All 23 Free Online Multiplayer Games on Whizard",
    jsonLd: buildJsonLdGraph({
      pageType: "CollectionPage",
      canonical,
      title: allGroup.seoTitle,
      description: allGroup.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "All Games", url: canonical },
      ],
      itemList: activeGames.map((g) => ({
        name: g.name,
        url: canonicalUrl(g.landingPath),
      })),
    }),
    ssrH1: "All games",
    ssrSummary: allGroup.intro,
    ssrSections: GAME_GROUPS.filter((g) => g.slug !== null).map((group) => {
      const groupGames = activeGames.filter((game) => game.groups[0] === group.id);
      return {
        heading: group.label,
        items: groupGames.map((g) => `${g.name} (${g.players}) — ${g.description}`),
        links: [
          { href: group.path, label: `Explore ${group.label}` },
          ...groupGames.map((g) => ({ href: g.landingPath, label: g.name })),
        ],
      };
    }),
    ssrFaqs: [],
    ssrLinks: [
      ...categoryLinks,
      ...activeGames.map((g) => ({ href: g.landingPath, label: g.name })),
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveQuizHub(robots: RobotsDirective, ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const quizGame = gameBySlug("quiz")!;
  const quizGroup = groupById("quiz")!;
  const canonical = canonicalUrl("/games/quiz");
  const ogImage = absoluteOgUrl(quizGroup.ogImage);

  if (ctx?.gamesOff?.includes("quiz")) {
    return {
      status: 200,
      title: "Quiz — Temporarily Unavailable | Whizard",
      description:
        "Whizard Quiz is temporarily unavailable right now. Browse all other free multiplayer browser games on Whizard.",
      canonical,
      robots: NOINDEX_FOLLOW,
      ogType: "website",
      ogImage,
      ogImageAlt: "Whizard Quiz",
      jsonLd: null,
      ssrH1: "Browse Quiz Topics",
      ssrSummary:
        "Quiz is currently unavailable while updates are underway. Explore other live multiplayer browser games on Whizard in the meantime.",
      ssrSections: [],
      ssrFaqs: [],
      ssrLinks: [
        { href: "/games", label: "All games" },
        { href: "/daily", label: "Daily Emoji Challenge" },
      ],
      isHome: false,
      cacheControl: CACHE_NO_STORE,
    };
  }

  const topics = playableTopics(ctx);
  const { minPlayers, maxPlayers } = gameModule("quiz");

  return {
    status: 200,
    title: quizGroup.seoTitle,
    description: quizGroup.seoDescription,
    canonical,
    robots,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Multiplayer Trivia Quiz Topics",
    jsonLd: buildJsonLdGraph({
      pageType: "CollectionPage",
      canonical,
      title: quizGroup.seoTitle,
      description: quizGroup.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "All Games", url: canonicalUrl("/games") },
        { name: "Quiz", url: canonical },
      ],
      game: {
        name: quizGame.name,
        url: canonical,
        description: quizGame.seoDescription,
        image: ogImage,
        genre: quizGroup.label,
        minPlayers,
        maxPlayers,
      },
      itemList: topics.map((topic) => ({
        name: `${topic.name} Quiz`,
        url: canonicalUrl(topic.path),
      })),
      faqs: quizGroup.faqs,
    }),
    ssrH1: "Browse Quiz Topics",
    ssrSummary: `Pick a topic and start a game with your friends! ${quizGroup.intro}`,
    ssrSections: [
      {
        heading: "Playable quiz topics",
        items: topics.map((t) => `${t.name} — ${t.tagline}`),
        links: topics.map((t) => ({ href: t.path, label: `${t.name} Quiz` })),
      },
      {
        heading: "Modes & study tools",
        items: quizGame.modes,
      },
    ],
    ssrFaqs: quizGroup.faqs,
    ssrLinks: [
      ...topics.map((t) => ({ href: t.path, label: `${t.name} Quiz` })),
      { href: "/study-and-exams", label: "Custom question banks & CBT exams" },
      { href: "/games", label: "All games" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveCategoryHub(
  group: GameGroupDef,
  robots: RobotsDirective,
  ctx?: DynamicSeoContext,
): ResolvedRouteSeo {
  if (group.id === "quiz") return resolveQuizHub(robots, ctx);
  const canonical = canonicalUrl(group.path);
  const ogImage = absoluteOgUrl(group.ogImage);
  const games = enabledGames(ctx).filter((g) => g.groups[0] === group.id);
  const otherGroups = GAME_GROUPS.filter((g) => g.slug !== null && g.id !== group.id);

  return {
    status: 200,
    title: group.seoTitle,
    description: group.seoDescription,
    canonical,
    robots,
    ogType: "website",
    ogImage,
    ogImageAlt: `${group.label} — Free Online Multiplayer Games on Whizard`,
    jsonLd: buildJsonLdGraph({
      pageType: "CollectionPage",
      canonical,
      title: group.seoTitle,
      description: group.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "All Games", url: canonicalUrl("/games") },
        { name: group.label, url: canonical },
      ],
      itemList: games.map((g) => ({
        name: g.name,
        url: canonicalUrl(g.landingPath),
      })),
      faqs: group.faqs,
    }),
    ssrH1: group.label,
    ssrSummary: group.intro,
    ssrSections: [
      {
        heading: `Games in ${group.label}`,
        items: games.map((g) => `${g.name} (${g.players}) — ${g.description}`),
        links: games.map((g) => ({ href: g.landingPath, label: g.name })),
      },
      {
        heading: "Other game categories",
        items: otherGroups.map((g) => g.label),
        links: otherGroups.map((g) => ({ href: g.path, label: g.label })),
      },
    ],
    ssrFaqs: group.faqs,
    ssrLinks: [
      ...games.map((g) => ({ href: g.landingPath, label: g.name })),
      { href: "/games", label: "All games" },
      { href: "/play-with-friends", label: "How to play with friends" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveGamePage(game: CatalogGameDef, ctx?: DynamicSeoContext): ResolvedRouteSeo {
  if (game.id === "quiz") return resolveQuizHub(INDEX_RICH, ctx);

  const canonical = canonicalUrl(game.landingPath);
  const ogImage = absoluteOgUrl(game.ogImage);
  const group = groupById(game.groups[0])!;

  if (ctx?.gamesOff?.includes(game.id)) {
    return {
      status: 200,
      title: `${game.name} — Temporarily Unavailable | Whizard`,
      description: `${game.name} is temporarily unavailable on Whizard right now. Explore all other free multiplayer browser games in ${group.label}.`,
      canonical,
      robots: NOINDEX_FOLLOW,
      ogType: "website",
      ogImage,
      ogImageAlt: `${game.name} on Whizard`,
      jsonLd: null,
      ssrH1: game.id === "jigsaw" ? "Jigsaw Pictures" : game.name,
      ssrSummary: `${game.name} is currently unavailable while updates are underway. Explore other free multiplayer browser games in ${group.label} or across all 23 Whizard games.`,
      ssrSections: [],
      ssrFaqs: [],
      ssrLinks: [
        { href: group.path, label: `More ${group.label}` },
        { href: "/games", label: "All games" },
      ],
      isHome: false,
      cacheControl: CACHE_NO_STORE,
    };
  }

  const { minPlayers, maxPlayers } = gameModule(game.id);
  const off = new Set(ctx?.gamesOff ?? []);
  const related = game.relatedIds
    .filter((id) => !off.has(id))
    .map((id) => CATALOG_GAMES.find((g) => g.id === id))
    .filter((g): g is CatalogGameDef => Boolean(g));

  const ssrH1 = game.id === "jigsaw" ? "Jigsaw Pictures" : game.name;

  return {
    status: 200,
    title: game.seoTitle,
    description: game.seoDescription,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: `${game.name} — ${group.label} (${game.players}) on Whizard`,
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title: game.seoTitle,
      description: game.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "All Games", url: canonicalUrl("/games") },
        { name: group.label, url: canonicalUrl(group.path) },
        { name: game.name, url: canonical },
      ],
      game: {
        name: game.name,
        url: canonical,
        description: game.seoDescription,
        image: ogImage,
        genre: group.label,
        minPlayers,
        maxPlayers,
      },
      faqs: game.faqs,
    }),
    ssrH1,
    ssrSummary: game.longSummary,
    ssrSections: [
      {
        heading: "How to play",
        items: game.howToPlay,
      },
      {
        heading: "Modes & settings",
        items: game.modes,
      },
      {
        heading: "What’s included",
        items: [game.contentSummary, `Players: ${game.players}`, `Category: ${group.label}`],
      },
      {
        heading: "Great for",
        items: game.greatFor,
      },
    ],
    ssrFaqs: game.faqs,
    ssrLinks: [
      { href: group.path, label: `All ${group.label}` },
      ...related.map((r) => ({ href: r.landingPath, label: r.name })),
      { href: "/games", label: "Browse all games" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveQuizTopicPage(topicId: string, ctx?: DynamicSeoContext): ResolvedRouteSeo {
  if (!topicIdSchema.safeParse(topicId).success) return notFoundResult();
  if (ctx?.topicsOff?.includes(topicId)) return notFoundResult();

  let topicSeo: QuizTopicSeoDef | null = null;
  let questionCount: number | undefined;

  if (ctx?.liveTopics !== undefined) {
    const live = ctx.liveTopics.find((t) => t.id === topicId && t.questionCount > 0);
    if (!live) return notFoundResult();
    questionCount = live.questionCount;
    topicSeo = topicSeoFor(live);
  } else {
    const shipped = QUIZ_CATEGORIES.find((t) => t.id === topicId);
    if (!shipped) return notFoundResult();
    questionCount = shipped.id === "bible" ? 510 : 180;
    topicSeo = topicSeoFor({
      id: shipped.id,
      name: shipped.name,
      tagline: shipped.tagline,
      questionCount,
    });
  }

  const canonical = canonicalUrl(topicSeo.path);
  const ogImage = absoluteOgUrl(topicSeo.ogImage);
  const headingName = /\bquiz$/i.test(topicSeo.name) ? topicSeo.name : `${topicSeo.name} Quiz`;
  const peerTopics = playableTopics(ctx)
    .filter((t) => t.id !== topicSeo.id)
    .slice(0, 6);

  return {
    status: 200,
    title: topicSeo.seoTitle,
    description: topicSeo.seoDescription,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: `${headingName} — Free Multiplayer Trivia on Whizard`,
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title: topicSeo.seoTitle,
      description: topicSeo.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "All Games", url: canonicalUrl("/games") },
        { name: "Quiz", url: canonicalUrl("/games/quiz") },
        { name: topicSeo.name, url: canonical },
      ],
      quizTopic: {
        name: headingName,
        url: canonical,
        description: topicSeo.seoDescription,
        about: topicSeo.name,
        image: ogImage,
      },
      faqs: topicSeo.faqs,
    }),
    ssrH1: headingName,
    ssrSummary: topicSeo.longSummary,
    ssrSections: [
      {
        heading: "What this quiz covers",
        items: topicSeo.covers,
      },
      {
        heading: "Quiz details",
        items: [
          ...(questionCount ? [`${questionCount} live multiple-choice questions`] : []),
          "Modes: Classic (untimed), Speed (10s, 20s, or 30s), and Elimination (3+ players)",
          "Difficulty: Easy, Medium, Hard, or Auto progression",
          "Free for 1–20 players in any browser (up to 200 live players with Pro)",
        ],
      },
    ],
    ssrFaqs: topicSeo.faqs,
    ssrLinks: [
      { href: "/games/quiz", label: "All quiz topics" },
      ...peerTopics.map((t) => ({ href: t.path, label: `${t.name} Quiz` })),
      { href: "/study-and-exams", label: "Custom banks & exams" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveGuidePage(guide: GuidePageDef, ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const canonical = canonicalUrl(guide.path);
  const ogImage = absoluteOgUrl(guide.ogImage);
  const pricing = ctx?.pricing ?? DEFAULT_PRICING;
  const activeGames = enabledGames(ctx);

  if (guide.slug === "play-with-friends") {
    const featuredIds = new Set([
      "impostor",
      "draw-and-guess",
      "most-likely-to",
      "would-you-rather",
      "how-well",
      "predict-me",
      "quiz",
      "emoji-decoder",
      "logic",
      "jigsaw",
    ]);
    const featured = activeGames.filter((g) => featuredIds.has(g.id));

    return {
      status: 200,
      title: guide.seoTitle,
      description: guide.seoDescription,
      canonical,
      robots: INDEX_RICH,
      ogType: "article",
      ogImage,
      ogImageAlt: `${guide.h1} — Whizard`,
      jsonLd: buildJsonLdGraph({
        pageType: "CollectionPage",
        canonical,
        title: guide.seoTitle,
        description: guide.seoDescription,
        ogImage,
        includeOrganization: true,
        breadcrumbs: [
          { name: "Home", url: canonicalUrl("/") },
          { name: guide.title, url: canonical },
        ],
        itemList: featured.map((g) => ({
          name: g.name,
          url: canonicalUrl(g.landingPath),
        })),
        faqs: guide.faqs,
      }),
      ssrH1: guide.h1,
      ssrSummary: guide.intro,
      ssrSections: [
        {
          heading: "Start a game night in 3 steps",
          items: [
            "Pick any of Whizard’s 23 browser games — no download or sign-up needed.",
            "Share the 6-character room code, invite link, or QR code with friends.",
            "Optionally open whizard.xyz/tv on a TV or projector so everyone plays from their phones.",
          ],
        },
        {
          heading: "Popular games for groups & couples",
          items: featured.map((g) => `${g.name} (${g.players}) — ${g.description}`),
          links: featured.map((g) => ({ href: g.landingPath, label: g.name })),
        },
      ],
      ssrFaqs: guide.faqs,
      ssrLinks: [
        { href: "/games", label: "All 23 games" },
        { href: "/games/party-and-social", label: "Party & Social games" },
        { href: "/games/couples", label: "Couples games" },
        { href: "/rooms", label: "Open public rooms" },
        { href: "/organisations", label: "Schools, churches & teams" },
      ],
      isHome: false,
      cacheControl: CACHE_PUBLIC,
    };
  }

  return {
    status: 200,
    title: guide.seoTitle,
    description: guide.seoDescription,
    canonical,
    robots: INDEX_RICH,
    ogType: "article",
    ogImage,
    ogImageAlt: `${guide.h1} — Whizard`,
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title: guide.seoTitle,
      description: guide.seoDescription,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: guide.title, url: canonical },
      ],
      webApp: {
        idFragment: "app",
        name: "Whizard Study & Exams",
        url: canonical,
        applicationCategory: "EducationalApplication",
        offers: pricingOffers(pricing, canonicalUrl("/pricing")),
      },
      faqs: guide.faqs,
    }),
    ssrH1: guide.h1,
    ssrSummary: guide.intro,
    ssrSections: [
      {
        heading: "Study & assessment features",
        items: [
          "12+ built-in quiz topics (2,490+ fact-checked questions) and free community question banks",
          "Solo practice, mistake mastery review, and timed CBT exam simulation",
          "Custom question banks built by typing or bulk importing Word (.docx/.doc), CSV, and plain text (Pro)",
          `Tests by Link: free for up to ${pricing.freePeople} people, or up to ${pricing.maxPeople} people with spreadsheet exports on Pro`,
        ],
      },
    ],
    ssrFaqs: guide.faqs,
    ssrLinks: [
      { href: "/games/quiz", label: "Browse quiz topics" },
      { href: "/organisations", label: "Whizard for schools, churches & teams" },
      { href: "/pricing", label: "Free vs Pro pricing" },
      { href: "/games", label: "All games" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveDaily(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/daily");
  const title = "Daily Emoji Challenge — 5 Free Emoji Puzzles Today | Whizard";
  const description =
    "Solve today’s 5 free Emoji Decoder puzzles on Whizard, keep your daily streak, and share your emoji result grid with friends — no account or download needed.";
  const ogImage = absoluteOgUrl("/og/games/emoji-decoder.jpg");

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Daily Emoji Challenge — 5 Free Emoji Puzzles Today",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Daily Challenge", url: canonical },
      ],
      game: {
        name: "Daily Emoji Challenge",
        url: canonical,
        description,
        image: ogImage,
        genre: "Puzzles",
        minPlayers: 1,
        maxPlayers: 1,
      },
    }),
    ssrH1: "Today’s 5 Emoji Puzzles",
    ssrSummary:
      "Every day brings 5 fresh Emoji Decoder puzzles shared by players worldwide. Play free in your browser, track your daily streak, and share a spoiler-free result grid with friends.",
    ssrSections: [
      {
        heading: "How the Daily Challenge works",
        items: [
          "5 new emoji puzzles unlock every day for everyone around the world",
          "No sign-up needed — keep your streak on your device or sync with an optional account",
          "Copy your spoiler-free emoji result grid to compare with friends",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/games/emoji-decoder", label: "Play Emoji Decoder multiplayer" },
      { href: "/games/puzzles", label: "More puzzle games" },
      { href: "/games", label: "All 23 games" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveRooms(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/rooms");
  const title = "Open Public Game Rooms — Join Live Browser Games | Whizard";
  const description =
    "Browse and join open public Whizard rooms right now, or host your own multiplayer quiz or party game room for anyone to join — free on phone or desktop.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_PLAIN,
    ogType: "website",
    ogImage,
    ogImageAlt: "Open Public Game Rooms on Whizard",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Open Rooms", url: canonical },
      ],
    }),
    ssrH1: "Open rooms",
    ssrSummary:
      "Join an open public Whizard room right now, or open your own room for anyone to jump into and play together live.",
    ssrSections: [
      {
        heading: "Play with anyone",
        items: [
          "Join live rooms across trivia quizzes, party games, puzzles, and word games",
          "No account required — jump in with a nickname in seconds",
          "Or host your own public or private room and invite friends by code or QR",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/games", label: "Browse all 23 games" },
      { href: "/play-with-friends", label: "Host a private game night" },
      { href: "/leaderboard", label: "Global leaderboard" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveLeaderboard(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/leaderboard");
  const title = "Whizard Leaderboard — Top Multiplayer Game Winners";
  const description =
    "See who has won the most multiplayer games with friends on Whizard. Play free party games, quizzes, and brain games to climb the global leaderboard.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_PLAIN,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Global Leaderboard",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Leaderboard", url: canonical },
      ],
    }),
    ssrH1: "Leaderboard",
    ssrSummary: "Most wins in games with friends across all 23 live multiplayer games on Whizard.",
    ssrSections: [],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/stats", label: "Community stats" },
      { href: "/games", label: "Play to climb the board" },
      { href: "/rooms", label: "Open public rooms" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveStats(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/stats");
  const title = "Whizard Community Stats — Live Games & Global Play";
  const description =
    "Explore live Whizard community stats: total games played, rooms created, most popular games and quiz topics, trending picks, and players around the world.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_PLAIN,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Live Community Stats",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Stats", url: canonical },
      ],
    }),
    ssrH1: "The world is playing Whizard",
    ssrSummary:
      "Real people. Real games. Real fun. From friends and families to classrooms and couples, Whizard brings people together through live browser games.",
    ssrSections: [],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/leaderboard", label: "Full leaderboard" },
      { href: "/games", label: "Browse all 23 games" },
      { href: "/games/quiz", label: "Browse quiz topics" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveOrganisations(ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const pricing = ctx?.pricing ?? DEFAULT_PRICING;
  const canonical = canonicalUrl("/organisations");
  const title = "Whizard for Schools, Churches & Teams — Live Quizzes & Tests";
  const description =
    "Run timed Tests by Link or live quizzes for up to 500 participants in schools, churches, and teams. Import Word or CSV questions; participants join free.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  // Schema.org v30.1 compliance: intentionally omits deprecated HowTo and only emits FAQPage when visible FAQs exist.
  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard for Schools, Churches and Teams",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Organisations", url: canonical },
      ],
    }),
    ssrH1: "For schools, churches and teams",
    ssrSummary:
      "Give a test people take in their own time, or run a quiz everyone plays together. Only the organiser pays for Pro — everyone else joins free.",
    ssrSections: [
      {
        heading: "Give a test",
        items: [
          "Pick a topic, or use your own questions from Word, CSV or typed in.",
          "Set a time limit and a closing time, and send the link to your group.",
          "People type their name and answer. You see every score as it comes in.",
        ],
      },
      {
        heading: "Run a live quiz",
        items: [
          "Create a room and pick a quiz, one of your own question banks, or any game.",
          "Everyone joins on their phone with the room code. Nobody needs an account.",
          "Put the scores on a TV or projector and play together.",
        ],
      },
      {
        heading: "Free or Pro",
        items: [
          `People in a test: Free up to ${pricing.freePeople} | Pro ${pricing.peopleStep} up to ${pricing.maxPeople} in steps of ${pricing.peopleStep}`,
          `People in a live room: Free up to ${MAX_PLAYERS} | Pro ${pricing.peopleStep} up to ${MAX_ROOM_PEOPLE}`,
          "Questions: Free uses built-in topics & community banks; Pro adds your own questions, spreadsheet score exports, and per-person answers",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/pricing", label: "See pricing" },
      { href: "/study-and-exams", label: "Study tools & CBT exams guide" },
      { href: "/games/quiz", label: "Browse quiz topics" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolvePricing(ctx?: DynamicSeoContext): ResolvedRouteSeo {
  const pricing = ctx?.pricing ?? DEFAULT_PRICING;
  const canonical = canonicalUrl("/pricing");
  const title = "Whizard Pricing — Free Games & Pro Plans for Big Groups";
  const ngnFormatted = pricing.proNgn.toLocaleString("en-US");
  const description = `Play all 23 games on Whizard free for up to ${MAX_PLAYERS} players. Upgrade to Pro from $${pricing.proUsd} or ₦${ngnFormatted}/month for custom question banks, Word/CSV import & big rooms.`;
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);
  const faqs = pricingFaqs();

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Pricing — Free Forever & Pro Plans",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Pricing", url: canonical },
      ],
      webApp: {
        idFragment: "app",
        name: "Whizard",
        url: canonical,
        applicationCategory: "GameApplication",
        offers: pricingOffers(pricing, canonical),
      },
      faqs,
    }),
    ssrH1: "Playing is free",
    ssrSummary:
      "Go Pro for your own questions and bigger groups. Pay for one month at a time — nothing renews automatically, and everyone who joins your room or test plays free.",
    ssrSections: [
      {
        heading: "Free ($0 / ₦0)",
        items: [
          "Every game",
          `Rooms of up to ${MAX_PLAYERS}`,
          "Quiz topics and community banks",
          "Solo practice",
          `Tests by link for up to ${pricing.freePeople} people`,
        ],
      },
      {
        heading: `Pro (from $${pricing.proUsd} or ₦${ngnFormatted}/month per ${pricing.peopleStep} people)`,
        items: [
          "Everything in Free",
          "Custom rounds up to 500 in any round-based game",
          `Live rooms of up to ${Math.min(pricing.peopleStep, MAX_ROOM_PEOPLE)} people (scales up to ${MAX_ROOM_PEOPLE})`,
          `Tests by link for up to ${pricing.peopleStep} people (scales up to ${pricing.maxPeople})`,
          "Your own questions, typed in or from Word, CSV and text files",
          "Everyone’s test scores as a spreadsheet",
          "Each person’s answers",
        ],
      },
    ],
    ssrFaqs: faqs,
    ssrLinks: [
      { href: "/organisations", label: "Schools, churches & teams" },
      { href: "/study-and-exams", label: "Study & CBT exams guide" },
      { href: "/games", label: "Play free games now" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveAbout(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/about");
  const title = "About Whizard — Free Multiplayer Party Games & Quizzes";
  const description =
    "Learn the story behind Whizard, the free browser multiplayer game platform built for friends, families, couples, classrooms, churches, and global communities.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_RICH,
    ogType: "website",
    ogImage,
    ogImageAlt: "About Whizard — Free Multiplayer Party Games & Quizzes",
    jsonLd: buildJsonLdGraph({
      pageType: "AboutPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "About", url: canonical },
      ],
    }),
    ssrH1: "More Than Just a Quiz.",
    ssrSummary:
      "Whizard is a multiplayer game platform that brings people together through fun, friendly competition. Play, learn, and make memories with your friends, family, classmates, or community — all in one place.",
    ssrSections: [
      {
        heading: "Built for People, Not Just Players.",
        items: [
          "Whizard started with a simple idea: quizzes are more fun together. What began as a personal project to make game nights with friends more exciting has grown into a platform used by families, friends, schools, churches and communities around the world.",
        ],
      },
      {
        heading: "Fun Brings People Closer",
        items: [
          "Connection First — Games are better when shared.",
          "Learning Can Be Fun — Knowledge feels different when it’s a game.",
          "For Everyone — From friends to families, classrooms to communities.",
          "A More Playful World — We believe in the power of play to bring people together.",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/games", label: "Explore all 23 games" },
      { href: "/play-with-friends", label: "Play with friends guide" },
      { href: "/organisations", label: "Schools, churches & teams" },
      { href: "/privacy", label: "Privacy policy" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolvePrivacy(): ResolvedRouteSeo {
  const canonical = canonicalUrl("/privacy");
  const title = "Whizard Privacy Policy — Plain-English Data & Account Info";
  const description =
    "Read Whizard’s plain-English privacy policy: no ads, no data selling, no tracking cookies, passkey or Google sign-in only, and full account export or deletion.";
  const ogImage = absoluteOgUrl(DEFAULT_OG_IMAGE);

  return {
    status: 200,
    title,
    description,
    canonical,
    robots: INDEX_PLAIN,
    ogType: "website",
    ogImage,
    ogImageAlt: "Whizard Privacy Policy",
    jsonLd: buildJsonLdGraph({
      pageType: "WebPage",
      canonical,
      title,
      description,
      ogImage,
      includeOrganization: true,
      breadcrumbs: [
        { name: "Home", url: canonicalUrl("/") },
        { name: "Privacy", url: canonical },
      ],
    }),
    ssrH1: "Privacy",
    ssrSummary:
      "Plain-English privacy policy for Whizard: no ads, no data selling, no tracking cookies, optional passkey or Google sign-in (never passwords), and full data export or account deletion.",
    ssrSections: [
      {
        heading: "Privacy commitments",
        items: [
          "Play free without an account — rooms do not require sign-up",
          "Optional accounts use passkeys or Google sign-in (only name and email used to sign you in)",
          "No third-party ad trackers or data brokers; hosted on Cloudflare",
          "Download your data or delete your account permanently at any time",
        ],
      },
    ],
    ssrFaqs: [],
    ssrLinks: [
      { href: "/about", label: "About Whizard" },
      { href: "/games", label: "Browse all games" },
    ],
    isHome: false,
    cacheControl: CACHE_PUBLIC,
  };
}

function resolveNormalizedPath(
  path: string,
  normalizedSearch: string,
  ctx?: DynamicSeoContext,
): ResolvedRouteSeo {
  // Core public pages
  if (path === "/") return resolveHome(ctx);

  if (path === "/games") {
    const params = new URLSearchParams(normalizedSearch);
    const rawKind = params.get("kind");
    if (rawKind !== null) {
      const group = rawKind !== "all" ? groupById(rawKind) : undefined;
      if (group && group.slug) {
        return resolveCategoryHub(group, INDEX_PLAIN, ctx);
      }
      return resolveAllGames(INDEX_PLAIN, ctx);
    }
    return resolveAllGames(INDEX_RICH, ctx);
  }

  if (path === "/daily") return resolveDaily();
  if (path === "/rooms") return resolveRooms();
  if (path === "/leaderboard") return resolveLeaderboard();
  if (path === "/stats") return resolveStats();
  if (path === "/organisations") return resolveOrganisations(ctx);
  if (path === "/pricing") return resolvePricing(ctx);
  if (path === "/about") return resolveAbout();
  if (path === "/privacy") return resolvePrivacy();

  // High-intent utility guides
  if (path === "/play-with-friends" || path === "/study-and-exams") {
    const guide = guideBySlug(path.slice(1));
    if (guide) return resolveGuidePage(guide, ctx);
  }

  // Category hubs & game landing pages under `/games/:slug`
  const gameMatch = /^\/games\/([^/]+)$/.exec(path);
  if (gameMatch) {
    const decoded = safeDecodeSegment(gameMatch[1] ?? "");
    if (!decoded) return notFoundResult();

    // Alias slug check first (e.g. `/games/logic` -> 301 `/games/sudoku`)
    const aliasGame = gameByAliasSlug(decoded);
    if (aliasGame) {
      return redirectResult(
        `${aliasGame.landingPath}${normalizedSearch}`,
        canonicalUrl(aliasGame.landingPath),
      );
    }

    // Category hub (includes `/games/quiz`, `/games/brain-games`, etc.)
    const group = groupBySlug(decoded);
    if (group) {
      return resolveCategoryHub(group, INDEX_RICH, ctx);
    }

    // Individual game landing page (includes `/games/jigsaw`, `/games/sudoku`, etc.)
    const game = gameBySlug(decoded);
    if (game) {
      return resolveGamePage(game, ctx);
    }

    return notFoundResult();
  }

  // Individual quiz topics `/quiz/:topic`
  const topicMatch = /^\/quiz\/([^/]+)$/.exec(path);
  if (topicMatch) {
    const decoded = safeDecodeSegment(topicMatch[1] ?? "");
    if (!decoded) return notFoundResult();
    return resolveQuizTopicPage(decoded, ctx);
  }

  // --- Private / auth / ephemeral routes (`200`, `noindex, nofollow`, `no-store`, `jsonLd: null`) ---

  // Live room invite `/r/:code`
  const roomMatch = /^\/r\/([^/]+)$/.exec(path);
  if (roomMatch) {
    const decoded = safeDecodeSegment(roomMatch[1] ?? "");
    const validCode = decoded ? normalizeRoomCode(decoded) : null;
    if (validCode) {
      return privateRouteResult({
        title: `Join Whizard Room ${validCode} — Play Live Multiplayer Games`,
        description: `Tap to join Whizard room ${validCode} and play free live multiplayer party games, quizzes, and brain games right in your browser — no sign-up required.`,
        canonical: canonicalUrl(`/r/${validCode}`),
        ssrH1: `Join room ${validCode}`,
        ssrSummary: `Enter room ${validCode} to play live on Whizard right in your browser — free, no sign-up required.`,
      });
    }
    return privateRouteResult({
      title: "Join a Whizard Room | Whizard",
      description:
        "Enter a 6-character Whizard room code to join a live multiplayer party game or quiz right in your browser — free, no sign-up needed.",
      canonical: null,
      ssrH1: "Join a room",
      ssrSummary:
        "Enter a valid 6-character Whizard room code to join your friends live in any browser.",
    });
  }

  // TV display `/tv` and `/tv/:code`
  const tvMatch = /^\/tv(?:\/([^/]+))?$/.exec(path);
  if (tvMatch) {
    const rawCode = tvMatch[1];
    if (rawCode === undefined) {
      return privateRouteResult({
        title: "Whizard TV Mode — Show a Room on the Big Screen",
        description:
          "Put your Whizard multiplayer game room on a TV, projector, or shared screen while everyone plays from their phone.",
        canonical: canonicalUrl("/tv"),
        ssrH1: "Show a room on this screen",
        ssrSummary:
          "Enter your Whizard room code to display live questions and scores on a TV or projector while players join from their phones.",
      });
    }
    const decoded = safeDecodeSegment(rawCode);
    const validCode = decoded ? normalizeRoomCode(decoded) : null;
    if (validCode) {
      return privateRouteResult({
        title: `Whizard TV Mode — Room ${validCode}`,
        description: `Display Whizard room ${validCode} live on your TV or projector while everyone plays on their own phone.`,
        canonical: canonicalUrl(`/tv/${validCode}`),
        ssrH1: "Show a room on this screen",
        ssrSummary: `Live TV display for Whizard room ${validCode}.`,
      });
    }
    return privateRouteResult({
      title: "Whizard TV Mode — Show a Room on the Big Screen",
      description:
        "Display a live Whizard multiplayer room on a TV or projector while everyone plays from their phone.",
      canonical: null,
      ssrH1: "Show a room on this screen",
      ssrSummary: "Enter a valid 6-character Whizard room code to show it on this screen.",
    });
  }

  if (path === "/dashboard") {
    return privateRouteResult({
      title: "Study Dashboard | Whizard",
      description:
        "Continue reviewing missed questions, manage custom question banks, and browse ready-made quizzes on Whizard.",
      canonical: canonicalUrl("/dashboard"),
      ssrH1: "Study dashboard",
      ssrSummary:
        "Your personal Whizard study dashboard for mistake review, custom question banks, and ready-made quiz practice.",
    });
  }

  if (path === "/account") {
    return privateRouteResult({
      title: "Account & Sign In | Whizard",
      description:
        "Sign in to Whizard with a passkey or Google to save stats, favourites, friends, and custom question banks.",
      canonical: canonicalUrl("/account"),
      ssrH1: "Your account",
      ssrSummary:
        "Sign in with a passkey or Google — no passwords needed — to keep your stats, friends, and study banks.",
    });
  }

  if (path === "/settings" || path === "/account/settings") {
    return privateRouteResult({
      title: "Settings | Whizard",
      description:
        "Manage sound, display, and account preferences on Whizard — available for signed-in players and guests alike.",
      canonical: canonicalUrl("/settings"),
      ssrH1: "Settings",
      ssrSummary: "Adjust your Whizard sound, gameplay, and account preferences.",
    });
  }

  if (path === "/avatar") {
    return privateRouteResult({
      title: "Avatar Creator | Whizard",
      description: "Customize your Whizard player avatar for multiplayer rooms and leaderboards.",
      canonical: canonicalUrl("/avatar"),
      ssrH1: "Avatar creator",
      ssrSummary: "Design your Whizard player avatar.",
    });
  }

  if (path === "/friends") {
    return privateRouteResult({
      title: "Friends & Study Groups | Whizard",
      description: "View your Whizard friends list, active rooms, and study groups.",
      canonical: canonicalUrl("/friends"),
      ssrH1: "Friends",
      ssrSummary: "Connect with friends and study groups on Whizard.",
    });
  }

  if (/^\/groups\/([^/]+)$/.test(path)) {
    return privateRouteResult({
      title: "Study Group | Whizard",
      description: "Collaborate on assigned question banks, quizzes, and leaderboards on Whizard.",
      canonical: null,
      ssrH1: "Study group",
      ssrSummary: "Access your Whizard study group assignments and leaderboard.",
    });
  }

  if (/^\/add\/([^/]+)$/.test(path)) {
    return privateRouteResult({
      title: "Add Friend | Whizard",
      description: "Accept a friend invite on Whizard to play multiplayer games together.",
      canonical: null,
      ssrH1: "Add friend",
      ssrSummary: "Open this invite to add a friend on Whizard.",
    });
  }

  if (path === "/tests" || path === "/tests/new" || /^\/tests\/([^/]+)$/.test(path)) {
    return privateRouteResult({
      title: "Tests by Link | Whizard",
      description:
        "Create and manage timed Whizard Tests by Link for classrooms, churches, and teams.",
      canonical: path === "/tests" ? canonicalUrl("/tests") : null,
      ssrH1: "Tests by link",
      ssrSummary: "Create, share, and grade timed Whizard tests by link.",
    });
  }

  if (/^\/t\/([^/]+)$/.test(path)) {
    return privateRouteResult({
      title: "Take a Timed Test | Whizard",
      description:
        "Open this link to take a timed Whizard quiz or exam in your browser — enter your name and begin with no account required.",
      canonical: null,
      ssrH1: "Take a test",
      ssrSummary:
        "Enter your name to take this timed Whizard test directly in your phone or desktop browser.",
    });
  }

  if (path === "/staff-invite") {
    return privateRouteResult({
      title: "Staff Invite | Whizard",
      description: "Accept a Whizard staff invitation.",
      canonical: canonicalUrl("/staff-invite"),
      ssrH1: "Staff invite",
      ssrSummary: "Accept your Whizard staff invite.",
    });
  }

  if (ADMIN_PATH_PATTERN.test(path)) {
    return privateRouteResult({
      title: "Admin | Whizard",
      description: "Whizard administration workspace.",
      canonical: canonicalUrl("/admin"),
      ssrH1: "Admin",
      ssrSummary: "Whizard administration panel.",
    });
  }

  if (path === "/banks") {
    return privateRouteResult({
      title: "Question Banks | Whizard",
      description:
        "Browse community question banks or manage your own custom question banks on Whizard.",
      canonical: canonicalUrl("/banks"),
      ssrH1: "Question banks",
      ssrSummary:
        "Discover community question banks and manage your own study banks for solo practice, timed exams, and multiplayer rooms.",
    });
  }

  if (/^\/banks\/([^/]+)\/exam$/.test(path)) {
    return privateRouteResult({
      title: "Timed Exam | Whizard",
      description: "Take a timed CBT exam simulation on Whizard.",
      canonical: null,
      ssrH1: "Timed exam",
      ssrSummary: "Complete this timed CBT exam simulation on Whizard.",
    });
  }

  const bankMatch = /^\/banks\/([^/]+)$/.exec(path);
  if (bankMatch) {
    const decoded = safeDecodeSegment(bankMatch[1] ?? "");
    if (decoded !== null && ctx?.publicBank && ctx.publicBank.id === decoded) {
      const bankName = sanitizeText(ctx.publicBank.name) || "Question Bank";
      const bankDesc = sanitizeText(ctx.publicBank.description ?? "");
      const count = ctx.publicBank.questionCount;
      const summary = bankDesc
        ? `${bankDesc} (${count} questions — practise solo, run a timed CBT exam, or play live with friends on Whizard.)`
        : `Practise ${count} questions from ${bankName} solo, take a timed CBT exam, or launch a live multiplayer quiz room on Whizard.`;
      return privateRouteResult({
        title: `${bankName} — Community Question Bank | Whizard`,
        description: summary.slice(0, 160),
        canonical: canonicalUrl(`/banks/${encodeURIComponent(ctx.publicBank.id)}`),
        ssrH1: bankName,
        ssrSummary: summary,
      });
    }
    // Zero private-bank leakage: never echo raw `:id` or private bank details!
    return privateRouteResult({
      title: "Question Bank — Study & Practise | Whizard",
      description:
        "Study, practise solo, run a timed CBT exam, or host a live multiplayer quiz room from a Whizard question bank.",
      canonical: null,
      ssrH1: "Question bank",
      ssrSummary:
        "Open this Whizard question bank to practise solo, take a timed exam, or play live with friends.",
    });
  }

  // UGC Player Profile `/u/:username` (`200`, `noindex, follow`, `no-store`, `jsonLd: null`)
  const playerMatch = /^\/u\/([^/]+)$/.exec(path);
  if (playerMatch) {
    const decoded = safeDecodeSegment(playerMatch[1] ?? "");
    if (decoded && USERNAME_PATTERN.test(decoded)) {
      return privateRouteResult({
        title: `@${decoded} — Player Profile | Whizard`,
        description: `View @${decoded}’s Whizard multiplayer game stats, recent matches, and favourite games.`,
        canonical: canonicalUrl(`/u/${decoded}`),
        robots: NOINDEX_FOLLOW,
        ssrH1: `@${decoded}`,
        ssrSummary: `Whizard player profile for @${decoded}.`,
      });
    }
    return privateRouteResult({
      title: "Player Profile | Whizard",
      description: "View player stats, favourite games, and friends on Whizard.",
      canonical: null,
      robots: NOINDEX_FOLLOW,
      ssrH1: "Player profile",
      ssrSummary: "View a player’s profile on Whizard.",
    });
  }

  return notFoundResult();
}

/**
 * Pure, deterministic SEO & GEO metadata resolver shared by Cloudflare Worker edge SSR (`apps/server`)
 * and React SPA client navigation (`apps/web`).
 */
export function resolveRouteSeo(
  pathname: string,
  search = "",
  ctx?: DynamicSeoContext,
): ResolvedRouteSeo {
  const rawPath = pathname === "" ? "/" : pathname;
  const normalizedSearch = normalizeSearch(search);

  // Prevent protocol-relative open redirects (`//evil.com/`) and invalid multi-slash URLs.
  if (!rawPath.startsWith("/") || rawPath.startsWith("//") || rawPath.includes("//")) {
    return notFoundResult();
  }

  // Explicit 1-hop canonical redirects (handles optional trailing slash in a single hop).
  if (rawPath === "/index.html" || rawPath === "/index.html/") {
    return redirectResult(`/${normalizedSearch}`, canonicalUrl("/"));
  }

  if (rawPath === "/organizations" || rawPath === "/organizations/") {
    return redirectResult(`/organisations${normalizedSearch}`, canonicalUrl("/organisations"));
  }

  // Non-root trailing slash normalization: 301 ONLY when stripped path is a valid route (zero 301->404 chains!).
  if (rawPath.length > 1 && rawPath.endsWith("/")) {
    const stripped = rawPath.slice(0, -1);
    const target = resolveNormalizedPath(stripped, normalizedSearch, ctx);
    if (target.status === 404) return target;
    if (target.status === 301 && target.redirectTo) return target;
    return redirectResult(`${stripped}${normalizedSearch}`, target.canonical);
  }

  return resolveNormalizedPath(rawPath, normalizedSearch, ctx);
}

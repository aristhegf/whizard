import {
  CANONICAL_ORIGIN,
  serializeJsonLd,
  type ResolvedRouteSeo,
  type RobotsDirective,
} from "@whizard/game-core";

const SEO_HEAD_START = "<!-- whizard-seo:start -->";
const SEO_HEAD_END = "<!-- whizard-seo:end -->";

/**
 * Escapes HTML text nodes (`&`, `<`, `>`, `"`, `'`).
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Escapes HTML attribute values safely.
 */
export function escapeAttr(value: string): string {
  return escapeHtml(value);
}

/**
 * Minimal HTML shell used strictly when `env.ASSETS` is unavailable (e.g., unit tests).
 */
export const FALLBACK_HTML_SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Live multiplayer party games and quizzes to play with friends, wherever they are. Free, and no sign-up needed." />
    <meta name="google-site-verification" content="VLvC1vmJ0WuOeAe_wmgrN0YQS7K5qXXUxtYlcQNcVD8" />
    <title>Whizard</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

const GOOGLE_SIGN_IN_DISCLOSURE =
  "No sign-up is needed to play. An optional account keeps your stats, favourite games and friends. You sign in with a passkey or with your Google account; there are no passwords. With Google sign-in Whizard receives only your name and email address, and uses them only to sign you in to your Whizard account.";

function buildSeoHeadTags(seo: ResolvedRouteSeo, robots: RobotsDirective): string {
  const tags: string[] = [SEO_HEAD_START, `<meta name="robots" content="${escapeAttr(robots)}" />`];
  if (seo.canonical !== null) {
    tags.push(`<link rel="canonical" href="${escapeAttr(seo.canonical)}" />`);
  }
  tags.push(
    `<link rel="alternate" type="text/markdown" href="${CANONICAL_ORIGIN}/llms.txt" title="Whizard LLM Index" />`,
    `<meta property="og:site_name" content="Whizard" />`,
    `<meta property="og:type" content="${escapeAttr(seo.ogType)}" />`,
    `<meta property="og:title" content="${escapeAttr(seo.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(seo.description)}" />`,
  );
  if (seo.canonical !== null) {
    tags.push(`<meta property="og:url" content="${escapeAttr(seo.canonical)}" />`);
  }
  tags.push(
    `<meta property="og:image" content="${escapeAttr(seo.ogImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeAttr(seo.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(seo.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeAttr(seo.ogImageAlt)}" />`,
  );
  if (seo.jsonLd !== null) {
    tags.push(
      `<script id="whizard-jsonld" type="application/ld+json">${serializeJsonLd(seo.jsonLd)}</script>`,
    );
  }
  tags.push(SEO_HEAD_END);
  return tags.join("\n    ");
}

function buildSsrRootMarkup(seo: ResolvedRouteSeo): string {
  const parts: string[] = [
    `<main style="position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;">`,
    `<h1>${escapeHtml(seo.ssrH1)}</h1>`,
    `<p>${escapeHtml(seo.ssrSummary)}</p>`,
  ];

  if (seo.isHome) {
    parts.push(`<p>${escapeHtml(GOOGLE_SIGN_IN_DISCLOSURE)}</p>`);
    parts.push(
      `<p><a href="/games" style="color:#ffc94d">Play now</a> · <a href="/about" style="color:#ffc94d">About Whizard</a> · <a href="/privacy" style="color:#ffc94d">Privacy policy</a></p>`,
    );
  }

  for (const section of seo.ssrSections) {
    parts.push(`<section>`);
    parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
    if (section.items.length > 0) {
      parts.push(`<ul>`);
      for (const item of section.items) {
        parts.push(`<li>${escapeHtml(item)}</li>`);
      }
      parts.push(`</ul>`);
    }
    if (section.links && section.links.length > 0) {
      parts.push(`<ul>`);
      for (const link of section.links) {
        parts.push(`<li><a href="${escapeAttr(link.href)}">${escapeHtml(link.label)}</a></li>`);
      }
      parts.push(`</ul>`);
    }
    parts.push(`</section>`);
  }

  if (seo.ssrFaqs.length > 0) {
    parts.push(`<section>`);
    parts.push(`<h2>Frequently asked questions</h2>`);
    parts.push(`<dl>`);
    for (const faq of seo.ssrFaqs) {
      parts.push(`<dt>${escapeHtml(faq.q)}</dt>`);
      parts.push(`<dd>${escapeHtml(faq.a)}</dd>`);
    }
    parts.push(`</dl>`);
    parts.push(`</section>`);
  }

  if (seo.ssrLinks.length > 0) {
    parts.push(`<nav aria-label="Explore Whizard">`);
    parts.push(`<ul>`);
    for (const link of seo.ssrLinks) {
      parts.push(`<li><a href="${escapeAttr(link.href)}">${escapeHtml(link.label)}</a></li>`);
    }
    parts.push(`</ul>`);
    parts.push(`</nav>`);
  }

  parts.push(`</main>`);
  return parts.join("\n        ");
}

function replaceRootInnerHtml(html: string, innerMarkup: string): string {
  const marker = '<div id="root">';
  const start = html.indexOf(marker);
  if (start === -1) return html;
  const contentStart = start + marker.length;

  // Locate the matching closing </div> by scanning nested div tags cleanly.
  let depth = 1;
  const divTag = /<\/?div\b[^>]*>/gi;
  divTag.lastIndex = contentStart;
  let match: RegExpExecArray | null;
  while ((match = divTag.exec(html)) !== null) {
    if (match[0].startsWith("</")) {
      depth--;
      if (depth === 0) {
        return `${html.slice(0, contentStart)}\n      ${innerMarkup}\n    ${html.slice(match.index)}`;
      }
    } else if (!match[0].endsWith("/>")) {
      depth++;
    }
  }
  return html;
}

/**
 * Pure TypeScript edge SSR HTML injector. Preserves `google-site-verification` and keeps the
 * Google OAuth branding disclosure verbatim on `/`, while serving matching semantic `#root`
 * markup and Schema.org JSON-LD to browsers and non-JS crawlers alike.
 */
export function renderSeoHtml(
  templateHtml: string,
  seo: ResolvedRouteSeo,
  opts?: { robotsOverride?: RobotsDirective },
): string {
  const robots = opts?.robotsOverride ?? seo.robots;
  let html = templateHtml;

  // 1. Replace or inject <title>.
  const titleTag = `<title>${escapeHtml(seo.title)}</title>`;
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, () => titleTag);
  } else {
    html = html.replace(/<\/head>/i, () => `    ${titleTag}\n  </head>`);
  }

  // 2. Replace or inject <meta name="description" ... />.
  const descTag = `<meta name="description" content="${escapeAttr(seo.description)}" />`;
  if (/<meta\b[^>]*\bname=["']description["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta\b[^>]*\bname=["']description["'][^>]*>/i, () => descTag);
  } else {
    html = html.replace(/<\/head>/i, () => `    ${descTag}\n  </head>`);
  }

  // 3. Remove any prior injected SEO block (idempotent re-rendering).
  const blockStart = html.indexOf(SEO_HEAD_START);
  const blockEnd = html.indexOf(SEO_HEAD_END);
  if (blockStart !== -1 && blockEnd !== -1 && blockEnd > blockStart) {
    html = `${html.slice(0, blockStart)}${html.slice(blockEnd + SEO_HEAD_END.length)}`;
  }

  // 4. Inject canonical, robots, OG, Twitter, llms.txt discovery, and JSON-LD before </head>.
  const headBlock = buildSeoHeadTags(seo, robots);
  html = html.replace(/<\/head>/i, () => `    ${headBlock}\n  </head>`);

  // 5. Replace #root inner content with matching semantic SSR markup.
  const rootMarkup = buildSsrRootMarkup(seo);
  html = replaceRootInnerHtml(html, rootMarkup);

  return html;
}

import {
  resolveRouteSeo,
  serializeJsonLd,
  type DynamicSeoContext,
  type ResolvedRouteSeo,
  type RobotsDirective,
} from "@whizard/game-core";
import { OLD_ORIGIN } from "@whizard/protocol";
import { useEffect } from "react";

const JSON_LD_ID = "whizard-jsonld";

function effectiveRobotsForOrigin(robots: RobotsDirective, origin: string): RobotsDirective {
  if (origin === OLD_ORIGIN) {
    return robots.startsWith("index") ? "noindex, follow" : robots;
  }
  try {
    const { hostname } = new URL(origin);
    if (
      hostname === "whizard.xyz" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1"
    ) {
      return robots;
    }
    return "noindex, nofollow";
  } catch {
    return robots;
  }
}

function setMeta(attr: "name" | "property", key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function removeMeta(attr: "name" | "property", key: string): void {
  document.head.querySelector(`meta[${attr}="${key}"]`)?.remove();
}

function setCanonical(href: string | null): void {
  const existing = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (href === null) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.setAttribute("href", href);
    return;
  }
  const link = document.createElement("link");
  link.setAttribute("rel", "canonical");
  link.setAttribute("href", href);
  document.head.appendChild(link);
}

function setJsonLd(jsonLd: Record<string, unknown> | null): void {
  const existing = document.getElementById(JSON_LD_ID);
  if (jsonLd === null) {
    existing?.remove();
    return;
  }
  const script =
    existing instanceof HTMLScriptElement ? existing : document.createElement("script");
  script.id = JSON_LD_ID;
  script.type = "application/ld+json";
  script.textContent = serializeJsonLd(jsonLd);
  if (!existing) document.head.appendChild(script);
}

/** Synchronizes document title, meta tags, canonical link, OG/Twitter cards, and JSON-LD. */
export function applyRouteSeo(seo: ResolvedRouteSeo, opts?: { origin?: string }): void {
  const origin =
    opts?.origin ?? (typeof location !== "undefined" ? location.origin : "https://whizard.xyz");
  const robots = effectiveRobotsForOrigin(seo.robots, origin);

  document.title = seo.title;
  setMeta("name", "description", seo.description);
  setMeta("name", "robots", robots);
  setCanonical(seo.canonical);

  setMeta("property", "og:site_name", "Whizard");
  setMeta("property", "og:type", seo.ogType);
  setMeta("property", "og:title", seo.title);
  setMeta("property", "og:description", seo.description);
  if (seo.canonical !== null) setMeta("property", "og:url", seo.canonical);
  else removeMeta("property", "og:url");
  setMeta("property", "og:image", seo.ogImage);
  setMeta("property", "og:image:width", "1200");
  setMeta("property", "og:image:height", "630");
  setMeta("property", "og:image:alt", seo.ogImageAlt);

  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", seo.title);
  setMeta("name", "twitter:description", seo.description);
  setMeta("name", "twitter:image", seo.ogImage);
  setMeta("name", "twitter:image:alt", seo.ogImageAlt);

  setJsonLd(seo.jsonLd);
}

/** Keeps `<head>` SEO metadata and JSON-LD synced across client-side SPA navigation. */
export function useRouteSeo(
  pathname: string,
  search: string,
  ctx?: DynamicSeoContext,
): ResolvedRouteSeo {
  const seo = resolveRouteSeo(pathname, search, ctx);
  useEffect(() => {
    applyRouteSeo(seo);
  }, [seo]);
  return seo;
}

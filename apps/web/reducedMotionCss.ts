import type { AcceptedPlugin, AtRule, Rule } from "postcss";

const QUERY = /^\(prefers-reduced-motion:\s*(reduce|no-preference)\)$/;

/**
 * Makes `@media (prefers-reduced-motion: …)` in our styles follow the page rather than the
 * device. `display.ts` marks <html> with `data-reduce-motion` when things should be still: what
 * the player chose under "Reduce animations", or the device's own setting until they choose. A
 * media query can't be overruled, so someone whose phone reduces motion could never turn the
 * animations back on here. `:where()` adds no specificity, so the cascade stays as written.
 */
export function reducedMotionCss(): AcceptedPlugin {
  return {
    postcssPlugin: "reduced-motion-follows-the-page",
    AtRule: {
      media(media: AtRule) {
        const wants = QUERY.exec(media.params)?.[1];
        if (!wants) return;
        const page =
          wants === "reduce"
            ? ":where([data-reduce-motion])"
            : ":where(html:not([data-reduce-motion]))";
        media.walkRules((rule: Rule) => {
          // Keyframe steps aren't selectors, and a nested rule follows the one it's in.
          const { parent } = rule;
          if (parent?.type === "rule") return;
          if (parent?.type === "atrule" && /keyframes$/.test((parent as AtRule).name)) return;
          rule.selectors = rule.selectors.map((selector) => `${page} ${selector}`);
        });
        media.replaceWith(media.nodes ?? []);
      },
    },
  };
}

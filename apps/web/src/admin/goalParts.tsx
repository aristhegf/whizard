import type { GoalMetric, GoalStatus } from "@whizard/protocol";
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "../ui/Icon";

/** A platform's own mark, which the icon set doesn't have. */
const mark = (path: string) => (
  <svg viewBox="0 0 24 24" width={24} height={24} fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d={path} />
  </svg>
);

/** `why`: what reaching it does for Whizard. */
export const METRICS: Record<
  GoalMetric,
  { name: string; why: string; colour: string; icon: ReactNode }
> = {
  visitors: {
    name: "New visitors",
    why: "More people find Whizard",
    colour: "#2f7bff",
    icon: <Icon name="globe" size={26} />,
  },
  games: {
    name: "Games",
    why: "Every game brings friends in",
    colour: "#8b3dff",
    icon: <Icon name="games" size={26} />,
  },
  accounts: {
    name: "Users",
    why: "People with accounts come back",
    colour: "#0aa5a0",
    icon: <Icon name="users" size={26} />,
  },
  pro: {
    name: "Pro users",
    why: "Pro pays for Whizard",
    colour: "#e07a00",
    icon: <Icon name="crown" size={26} />,
  },
  instagram: {
    name: "Instagram",
    why: "New players find us there",
    colour: "#d62976",
    icon: mark(
      "M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.500 4h-9ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm5.200-3.400a1.200 1.200 0 1 1 0 2.400 1.200 1.200 0 0 1 0-2.400Z",
    ),
  },
  tiktok: {
    name: "TikTok",
    why: "New players find us there",
    colour: "#07061d",
    icon: mark(
      "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
    ),
  },
  youtube: {
    name: "YouTube",
    why: "New players find us there",
    colour: "#e0202b",
    icon: mark(
      "M6 4.500h12a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5v-5a5 5 0 0 1 5-5Zm3.700 3.900v7.200l6.300-3.600-6.300-3.600Z",
    ),
  },
  x: {
    name: "X",
    why: "New players find us there",
    colour: "#07061d",
    icon: mark(
      "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
    ),
  },
};

/** What a goal's colour says, for anyone who can't see it. */
export const STATUS: Record<GoalStatus, string> = {
  hit: "Reached",
  "on-track": "On track",
  slipping: "Slipping",
  "off-track": "Off track",
  missed: "Missed",
  waiting: "Not started",
};

export function GoalBadge({ metric }: { metric: GoalMetric }) {
  const { colour, icon } = METRICS[metric];
  return (
    <span className="goal-badge" style={{ "--badge": colour } as CSSProperties}>
      {icon}
    </span>
  );
}

/** Digits as typed, with or without commas. null: left empty. NaN: not a number. */
export function typed(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  if (digits === "") return null;
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

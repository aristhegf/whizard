import type { FollowerPlatform } from "@whizard/protocol";
import type { Env } from "./env";
import { readTiktok } from "./tiktok";

/** Whizard's name on YouTube and X. */
const HANDLE = "playwhizard";

/** Whether a platform's key is set, so its count is read for us. TikTok is connected instead. */
export const isAutomatic = (env: Env, platform: FollowerPlatform): boolean =>
  (platform === "youtube" && Boolean(env.YOUTUBE_API_KEY)) ||
  (platform === "x" && Boolean(env.X_BEARER_TOKEN));

async function readJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  // The body can repeat the request, so only the status is logged.
  if (!response.ok) throw new Error(`answered ${response.status}`);
  return response.json();
}

const whole = (value: unknown): number | null => {
  const n = typeof value === "string" && value !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;
};

/** The follower count on one platform now, or null if it can't be read. */
export async function readFollowers(env: Env, platform: FollowerPlatform): Promise<number | null> {
  try {
    if (platform === "tiktok") return await readTiktok(env);
    if (platform === "youtube" && env.YOUTUBE_API_KEY) {
      const body = (await readJson(
        `https://www.googleapis.com/youtube/v3/channels?part=statistics&forHandle=${HANDLE}`,
        { "X-Goog-Api-Key": env.YOUTUBE_API_KEY },
      )) as { items?: { statistics?: { subscriberCount?: string } }[] };
      return whole(body.items?.[0]?.statistics?.subscriberCount);
    }
    if (platform === "x" && env.X_BEARER_TOKEN) {
      const body = (await readJson(
        `https://api.x.com/2/users/by/username/${HANDLE}?user.fields=public_metrics`,
        { Authorization: `Bearer ${env.X_BEARER_TOKEN}` },
      )) as { data?: { public_metrics?: { followers_count?: number } } };
      return whole(body.data?.public_metrics?.followers_count);
    }
  } catch (error) {
    console.error(`Couldn’t read followers on ${platform}`, error);
  }
  return null;
}

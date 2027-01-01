import type { Presence } from "./presence";
import type { Room } from "./room";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  PRESENCE: DurableObjectNamespace<Presence>;
  DB: D1Database;
  /** Per address: presence connections, and rooms created. */
  PRESENCE_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
  REPORT_LIMIT: RateLimit;
  /** Room connections (joins and reconnects). */
  JOIN_LIMIT: RateLimit;
  /** Bank and question writes: create, rename, add, edit, delete. */
  BANK_LIMIT: RateLimit;
  /** Opening and starting a test by link: high, as a whole class can share one address. */
  TEST_LIMIT?: RateLimit;
  /** Saving answers, per person taking a test. */
  TEST_SAVE_LIMIT?: RateLimit;
  /** Google sign-in starts and callbacks. */
  AUTH_LIMIT?: RateLimit;
  /** The OAuth client for Sign in with Google. Without both, the Google button is hidden. */
  GOOGLE_CLIENT_ID?: string;
  /** A Worker secret (wrangler secret put GOOGLE_CLIENT_SECRET), never in git. */
  GOOGLE_CLIENT_SECRET?: string;
  /** Google Gemini, for answering key-less CSV imports. Absent when not configured. */
  GEMINI_API_KEY?: string;
  /** Which Gemini model answers imports; defaults to a current Flash model. */
  GEMINI_MODEL?: string;
  /** Resend, for sending emails. A Worker secret; without it Whizard sends none. */
  RESEND_API_KEY?: string;
  /** YouTube's and X's keys, for reading our follower counts. Without one, admins type it in. */
  YOUTUBE_API_KEY?: string;
  X_BEARER_TOKEN?: string;
  /** The TikTok app an admin connects our account to, for the same. */
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  /** Bachs API key (sk_live_... or sk_sandbox_...) for checkout sessions. */
  BACHS_API_KEY?: string;
  /** Bachs webhook secret for verifying incoming webhook signatures. */
  BACHS_WEBHOOK_SECRET?: string;
  /** Optional override for Bachs API base URL. */
  BACHS_API_URL?: string;
}

import type { Env } from "./env";

/** Who Whizard's emails come from. Replies to it are forwarded to the team. */
const FROM = "Whizard <hello@whizard.xyz>";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends an email through Resend. False when it couldn't be, or when no key is set up, so whoever
 * asked can offer another way.
 */
export async function sendEmail(env: Env, email: Email): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: FROM, ...email, to: [email.to] }),
      signal: AbortSignal.timeout(10_000),
    });
    // The status alone: the answer can repeat the address.
    if (!response.ok) console.error("Couldn’t send an email", response.status);
    return response.ok;
  } catch (error) {
    console.error("Couldn’t send an email", error);
    return false;
  }
}

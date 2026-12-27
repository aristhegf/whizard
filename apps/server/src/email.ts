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
 * Sends an email through SendByte. False when it couldn't be, or when no key is set up, so
 * whoever asked can offer another way.
 */
export async function sendEmail(env: Env, email: Email): Promise<boolean> {
  if (!env.SENDBYTE_API_KEY) return false;
  try {
    const response = await fetch("https://api.sendbyte.africa/v1/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SENDBYTE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        ...email,
        // Links in Whizard’s emails can let someone in, so they never go through a redirect.
        tracking: { opens: false, clicks: false },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      // The status alone: the answer can repeat the address.
      console.error("Couldn’t send an email", response.status);
      return false;
    }
    // A test key is answered the same way, but nothing is delivered.
    const { sandbox } = (await response.json()) as { sandbox?: boolean };
    return sandbox !== true;
  } catch (error) {
    console.error("Couldn’t send an email", error);
    return false;
  }
}

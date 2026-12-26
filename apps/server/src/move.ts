import { randomToken } from "@whizard/game-core";
import { OLD_ORIGIN, SITE_ORIGIN } from "@whizard/protocol";
import { z } from "zod";
import { safeNext } from "./google";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { createSession, currentSession } from "./sessions";

// Moving a browser from the old address to the new one. Browsers keep sign-ins, guest details and
// open rooms per address, so the old address's page posts them here, once, on its way over:
//
//   old address: POST /api/move/code     a one-time code for whoever is signed in there
//   new address: POST /api/move          a form post from the old address, answered with a page
//                                        that keeps the details and swaps the code
//   new address: POST /api/move/sign-in  the code, for a session
//
// The form post's Origin header says it came from the old address, and other sites can't fake it,
// so nobody can plant their own details or account in someone else's browser.

const CODE_TTL_MS = 2 * 60_000;

/** `POST /api/move/code`, on the old address. */
export async function moveCode(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { env, request } = context;
  const headers = { "Cache-Control": "no-store" };
  const now = Date.now();
  const session = await currentSession(request, env, now);
  if (!session) return Response.json({ code: null }, { headers });
  const code = randomToken(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").bind(now),
    env.DB.prepare(
      "INSERT INTO auth_challenges (id, kind, challenge, data, expires_at) VALUES (?, 'move', '', ?, ?)",
    ).bind(code, JSON.stringify({ userId: session.user.id }), now + CODE_TTL_MS),
  ]);
  return Response.json({ code }, { headers });
}

const signInSchema = z.object({ code: z.string().min(1).max(64) });

/** `POST /api/move/sign-in`, on the new address. Each code works once. */
export async function moveSignIn(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { env } = context;
  const { code } = await readJson(context.request, signInSchema);
  const now = Date.now();
  const row = await env.DB.prepare(
    "DELETE FROM auth_challenges WHERE id = ? AND kind = 'move' RETURNING data, expires_at",
  )
    .bind(code)
    .first<{ data: string; expires_at: number }>();
  if (!row || row.expires_at < now) {
    throw new HttpError(400, "code_expired", "That took too long. Please sign in again.");
  }
  const { userId } = JSON.parse(row.data) as { userId: string };
  return Response.json(
    { ok: true },
    { headers: { "Set-Cookie": await createSession(env, userId, now) } },
  );
}

/** The saved details, if they're the plain text values our pages keep. */
function savedDetails(text: string): Record<string, string> {
  try {
    const parsed = z.record(z.string(), z.string()).safeParse(JSON.parse(text));
    if (!parsed.success) return {};
    return Object.fromEntries(
      Object.entries(parsed.data).filter(([key]) => key.startsWith("whizard")),
    );
  } catch {
    return {};
  }
}

/**
 * Runs on the page `POST /api/move` answers with. Only a browser's first move brings its details
 * and sign-in: after that the new address has the newer ones, and following an old link mustn't
 * sign someone back in who has signed out here. Signing in with an old passkey always counts.
 */
const MOVE_IN_SCRIPT = `(async () => {
  const move = JSON.parse(document.getElementById("move").textContent);
  const DONE = "whizard:moved-in";
  const ROOMS = "whizard:sessions";
  let first = true;
  try {
    first = localStorage.getItem(DONE) === null;
    if (first) {
      for (const [key, value] of Object.entries(move.data)) {
        const mine = localStorage.getItem(key);
        if (mine === null) localStorage.setItem(key, value);
        else if (key === ROOMS) {
          const rooms = { ...JSON.parse(value), ...JSON.parse(mine) };
          localStorage.setItem(key, JSON.stringify(rooms));
        }
      }
    }
  } catch {}
  try {
    if (move.code && (first || move.signIn)) {
      await fetch("/api/move/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: move.code }),
      });
    }
    localStorage.setItem(DONE, "1");
  } catch {}
  location.replace(move.next);
})();`;

/** `POST /api/move`, on the new address: a form post from the old one's page. */
export async function moveIn({ request, url }: RequestContext): Promise<Response> {
  if (url.origin !== SITE_ORIGIN || request.headers.get("Origin") !== OLD_ORIGIN) {
    return new Response(null, { status: 303, headers: { Location: "/" } });
  }
  const form = await request.formData().catch(() => new FormData());
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const move = {
    next: safeNext(field("next"), "signin", url.origin),
    code: field("code") || null,
    signIn: field("signIn") === "1",
    data: savedDetails(field("data")),
  };
  // Escaped so nothing in it can close the script element.
  const json = JSON.stringify(move).replace(/</g, "\\u003c");
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0d0b30" />
    <title>Whizard</title>
    <style>body { margin: 0; background: #0d0b30; }</style>
  </head>
  <body>
    <script type="application/json" id="move">${json}</script>
    <script>${MOVE_IN_SCRIPT}</script>
  </body>
</html>
`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

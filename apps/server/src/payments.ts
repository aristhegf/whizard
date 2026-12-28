import {
  PRO_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
  PEOPLE_SIZES,
  PEOPLE_STEP,
  checkoutRequestSchema,
  proPrice,
  type CheckoutRequest,
  type CheckoutResponse,
} from "@whizard/protocol";
import { countryCode } from "./analytics";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { requireUser } from "./account";
import { extended, isActive, loadPro, savePro } from "./pro";

const DEFAULT_SANDBOX_URL = "https://sandbox-api.bachs.io";
const DEFAULT_LIVE_URL = "https://api.bachs.io";

/** Check signature on incoming Bachs webhook using HMAC-SHA256 of `${timestamp}.${rawBody}`. */
export async function verifyBachsWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signature: string,
): Promise<boolean> {
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    const data = encoder.encode(`${timestamp}.${rawBody}`);

    // Clean signature header (handles prefixes like 'v1=' or 'sha256=' if present)
    const cleanSig = signature.replace(/^(v1|sha256)=/, "").trim();

    // Check if hex encoded
    let sigBytes: Uint8Array | null = null;
    if (/^[0-9a-fA-F]{64}$/.test(cleanSig)) {
      const bytes = new Uint8Array(cleanSig.length / 2);
      for (let i = 0; i < cleanSig.length; i += 2) {
        bytes[i / 2] = parseInt(cleanSig.slice(i, i + 2), 16);
      }
      sigBytes = bytes;
    } else {
      // Try base64
      try {
        const bin = atob(cleanSig);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        sigBytes = bytes;
      } catch {
        sigBytes = null;
      }
    }

    if (!sigBytes || sigBytes.length === 0) return false;
    return await crypto.subtle.verify("HMAC", key, sigBytes, data);
  } catch {
    return false;
  }
}

/**
 * `GET /api/geo`
 * Returns visitor's detected country and recommended currency and price.
 */
export async function getGeo(context: RequestContext): Promise<Response> {
  const cfCountry = countryCode((context.request.cf as { country?: unknown } | undefined)?.country);
  const isNigeria = cfCountry === "NG";
  return Response.json(
    {
      country: cfCountry,
      currency: isNigeria ? "NGN" : "USD",
      price: isNigeria ? PRO_MONTHLY_PRICE_NGN : PRO_MONTHLY_PRICE_USD,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}

/**
 * `POST /api/payments/bachs/checkout`
 * Creates a hosted checkout session with Bachs and returns the redirect URL.
 */
export async function createBachsCheckout(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const { currency, people, returnTo } = await readJson<CheckoutRequest>(
    context.request,
    checkoutRequestSchema,
  );

  const current = await loadPro(context.env.DB, user.id);
  if (isActive(current, Date.now()) && current.until === null) {
    throw new HttpError(409, "pro_unending", "Your Pro doesn’t end, so there’s nothing to pay.");
  }

  const apiKey = context.env.BACHS_API_KEY;
  if (!apiKey) {
    throw new HttpError(
      503,
      "payments_unavailable",
      "Payment processing is currently being configured. Please check back shortly.",
    );
  }

  const isSandbox = apiKey.startsWith("sk_sandbox");
  const baseUrl = context.env.BACHS_API_URL || (isSandbox ? DEFAULT_SANDBOX_URL : DEFAULT_LIVE_URL);

  const origin = new URL(context.request.url).origin;
  const target =
    returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/pricing";
  const successUrl = `${origin}${target}?payment=success`;
  const cancelUrl = `${origin}${target}?payment=cancelled`;

  const amount = proPrice(people, currency).toFixed(2);

  const sessionPayload = {
    pricing: {
      amount,
      currency,
    },
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      userId: user.id,
      username: user.username,
      currency,
      people: String(people),
    },
  };

  let res: globalThis.Response;
  try {
    res = await fetch(`${baseUrl}/v1/checkout-sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(sessionPayload),
    });
  } catch {
    throw new HttpError(
      502,
      "gateway_unreachable",
      "Could not reach payment gateway. Please try again.",
    );
  }

  if (!res.ok) {
    throw new HttpError(
      502,
      "checkout_failed",
      "Could not initialize checkout. Please try again later.",
    );
  }

  const data = (await res.json()) as { checkout_url?: string; checkoutUrl?: string };
  const checkoutUrl = data.checkout_url || data.checkoutUrl;
  if (!checkoutUrl) {
    throw new HttpError(502, "checkout_failed", "Checkout URL missing from gateway response.");
  }

  const response: CheckoutResponse = { checkoutUrl };
  return Response.json(response);
}

/** How far from now a webhook's timestamp may be, as Bachs advises. */
const WEBHOOK_TOLERANCE_S = 300;

interface BachsEvent {
  id?: string;
  type?: string;
  data?: {
    /** The older payloads' only ID. */
    id?: string;
    checkout_id?: string | null;
    payment_status?: string;
    amount?: string | number;
    currency?: string;
    metadata?: Record<string, string | undefined> | null;
  };
}

/**
 * `POST /api/payments/bachs/webhook`: a finished checkout gives or extends Pro. Bachs may send an
 * event more than once, and sends both `checkout.completed` and `collection.succeeded` for one
 * payment, so a payment is known by its checkout and counts once.
 */
export async function handleBachsWebhook(context: RequestContext): Promise<Response> {
  const { env, request } = context;
  const secret = env.BACHS_WEBHOOK_SECRET;
  // Without the secret anyone could claim to have paid. A 5xx makes Bachs try again later.
  if (!secret) {
    console.error("BACHS_WEBHOOK_SECRET isn’t set, so payments can’t be checked");
    throw new HttpError(503, "webhook_not_configured", "Webhook secret isn’t configured.");
  }
  const signature = request.headers.get("X-Bachs-Signature");
  const timestamp = request.headers.get("X-Bachs-Timestamp");
  const rawBody = await request.text();
  if (!signature || !timestamp) {
    throw new HttpError(401, "missing_signature", "Webhook signature or timestamp missing.");
  }
  if (!(await verifyBachsWebhookSignature(secret, timestamp, rawBody, signature))) {
    throw new HttpError(401, "invalid_signature", "Webhook signature verification failed.");
  }
  const now = Date.now();
  if (!(Math.abs(now / 1000 - Number(timestamp)) <= WEBHOOK_TOLERANCE_S)) {
    throw new HttpError(401, "stale_signature", "Webhook timestamp is too old.");
  }

  let event: BachsEvent;
  try {
    event = JSON.parse(rawBody) as BachsEvent;
  } catch {
    throw new HttpError(400, "invalid_json", "Webhook body is not valid JSON.");
  }
  const data = event.data ?? {};
  const paid =
    event.type === "collection.succeeded" ||
    (event.type === "checkout.completed" && data.payment_status !== "no_payment_required");
  const reference = data.checkout_id ?? data.id;
  const userId = data.metadata?.userId;
  if (!paid || !reference || !userId) return Response.json({ received: true });

  const db = env.DB;
  const id = `bachs_${reference}`;
  const asked = Number(data.metadata?.people);
  const people = PEOPLE_SIZES.includes(asked) ? asked : PEOPLE_STEP;
  const currency = data.metadata?.currency === "USD" ? "USD" : "NGN";
  const amount = Math.round(Number(data.amount)) || proPrice(people, currency);
  // Someone may delete their account between paying and this arriving.
  const user = await db
    .prepare("SELECT id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: string }>();
  await db.batch([
    ...(user
      ? [
          savePro(
            db,
            user.id,
            extended(await loadPro(db, user.id), 1, people, now),
            "paid",
            now,
            id,
          ),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO payments (id, user_id, username, amount, currency, months, method, note, paid_at, recorded_by)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, 'bachs', ?6, ?7, NULL)
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(
        id,
        user?.id ?? null,
        data.metadata?.username ?? "user",
        amount,
        String(data.currency ?? currency).toUpperCase(),
        `Up to ${people} people`,
        now,
      ),
  ]);
  return Response.json({ received: true });
}

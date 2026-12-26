import type { z } from "zod";
import type { Env } from "./env";
import { networkPrefix } from "./analytics";

export interface RequestContext {
  request: Request;
  env: Env;
  url: URL;
  /** Capture groups from the route pattern. */
  params: string[];
  ctx: ExecutionContext;
}

export type Handler = (context: RequestContext) => Promise<Response>;

/** Thrown by handlers to answer with a JSON error. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

const MAX_BODY_BYTES = 16 * 1024;

/** Parses and validates a JSON body. Anything malformed is a 400. */
export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = MAX_BODY_BYTES,
): Promise<T> {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, "too_large", "Request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "bad_request", "Request body must be JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "bad_request", "Request was not understood.");
  return parsed.data;
}

/**
 * Cookie-authenticated requests that change something must come from our own pages. Browsers
 * always send Origin on these, so a missing or foreign one means another site is trying.
 */
export function requireSameOrigin({ request, url }: RequestContext): void {
  if (request.headers.get("Origin") !== url.origin) {
    throw new HttpError(403, "bad_origin", "Request came from another site.");
  }
}

export function isSameOrigin(request: Request, url: URL): boolean {
  return request.headers.get("Origin") === url.origin;
}

/**
 * Checks a per-address rate limit. Local development and tests share one private address, so
 * only public addresses are limited.
 */
export async function withinLimit(limiter: RateLimit, request: Request): Promise<boolean> {
  const network = networkPrefix(request.headers.get("CF-Connecting-IP"));
  if (!network) return true;
  const { success } = await limiter.limit({ key: network });
  return success;
}

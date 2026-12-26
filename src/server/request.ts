import { createHmac } from "node:crypto";

export const ADMIN_COOKIE_DEV = "gizmatch_admin";
export const ADMIN_COOKIE_PROD = "__Host-gizmatch_admin";

export function adminCookieName(isProduction: boolean): string {
  return isProduction ? ADMIN_COOKIE_PROD : ADMIN_COOKIE_DEV;
}

/**
 * CSRF defence for state-changing requests. Browsers always send Origin on cross-site and
 * same-site fetch POST requests, so a request without a matching Origin is refused.
 * Combined with SameSite=Strict on the admin cookie, this blocks cross-site form posts.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * A stable key for rate limiting that does not store the IP address. The address is combined with
 * a server secret using HMAC, so the database holds only an opaque value.
 */
export function clientKey(request: Request, env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 16) {
    if (env.NODE_ENV === "production") throw new Error("RATE_LIMIT_SECRET must be set (16+ characters) in production");
  }
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", secret && secret.length >= 16 ? secret : "development-only-not-secret")
    .update(ip)
    .digest("base64url")
    .slice(0, 32);
}

/** Reads a JSON body with a hard size limit. Refuses non-JSON content types and oversized bodies. */
export async function readJson(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 | 415 }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return { ok: false, status: 415 };
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return { ok: false, status: 413 };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, status: 413 };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400 };
  }
}

/**
 * Keys a browser-local visitor identifier with the server secret before it is stored. The raw identifier
 * never reaches the database, so the stored value cannot be matched without the secret.
 */
export function visitorKey(visitorId: string, env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.RATE_LIMIT_SECRET;
  const usable = secret !== undefined && secret.length >= 16;
  if (!usable && env.NODE_ENV === "production") {
    throw new Error("RATE_LIMIT_SECRET must be set (16+ characters) in production");
  }
  return createHmac("sha256", usable ? secret : "development-only-not-secret")
    .update(`visitor:${visitorId}`)
    .digest("base64url");
}

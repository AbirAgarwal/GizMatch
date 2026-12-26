import { normaliseIndianMobile } from "@/lib/phone";

/**
 * The only identities permitted to sign in to GizMatch Admin.
 *
 * The phone numbers are private server-side environment variables (ADMIN_PHONE_1, ADMIN_PHONE_2).
 * They are not in source code, not in the client bundle, and not in any repository file. The list is
 * built from those two variables on each request and frozen, so a request cannot widen it. If a
 * variable is missing or invalid, that identity is simply absent and cannot sign in.
 *
 * A phone number here is an identifier chosen by the owner. It is not a verified phone number: no SMS
 * is sent. Sign-in also requires the TOTP code from that administrator's authenticator app.
 */
export interface AdminIdentity {
  readonly id: "admin-1" | "admin-2";
  readonly phoneE164: string;
  /** Name of the environment variable holding this administrator's base32 TOTP secret. */
  readonly totpSecretEnv: string;
}

const SLOTS = [
  { id: "admin-1", phoneEnv: "ADMIN_PHONE_1", totpSecretEnv: "ADMIN_TOTP_SECRET_1" },
  { id: "admin-2", phoneEnv: "ADMIN_PHONE_2", totpSecretEnv: "ADMIN_TOTP_SECRET_2" },
] as const;

/**
 * Builds the allowlist from the environment. Returns only slots whose phone number is valid
 * and distinct from every other slot. An invalid or duplicated number removes that slot.
 */
export function loadAdminIdentities(env: NodeJS.ProcessEnv = process.env): readonly AdminIdentity[] {
  const seen = new Map<string, number>();
  for (const slot of SLOTS) {
    const canonical = normaliseIndianMobile(env[slot.phoneEnv] ?? "");
    if (canonical) seen.set(canonical, (seen.get(canonical) ?? 0) + 1);
  }
  const identities: AdminIdentity[] = [];
  for (const slot of SLOTS) {
    const canonical = normaliseIndianMobile(env[slot.phoneEnv] ?? "");
    if (!canonical || (seen.get(canonical) ?? 0) > 1) continue;
    identities.push(Object.freeze({ id: slot.id, phoneE164: canonical, totpSecretEnv: slot.totpSecretEnv }));
  }
  return Object.freeze(identities);
}

/** Returns the administrator for a phone number, or undefined. Accepts any format that normaliseIndianMobile accepts. */
export function findAdminByPhone(rawPhone: unknown, env: NodeJS.ProcessEnv = process.env): AdminIdentity | undefined {
  if (typeof rawPhone !== "string") return undefined;
  const canonical = normaliseIndianMobile(rawPhone);
  if (!canonical) return undefined;
  return loadAdminIdentities(env).find((admin) => admin.phoneE164 === canonical);
}

export function adminById(id: string, env: NodeJS.ProcessEnv = process.env): AdminIdentity | undefined {
  return loadAdminIdentities(env).find((admin) => admin.id === id);
}

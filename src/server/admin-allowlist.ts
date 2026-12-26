import { normaliseIndianMobile } from "@/lib/phone";

/**
 * The only identities permitted to sign in to GizMatch Admin. This list is part of the server code
 * and is frozen at runtime, so it cannot be changed by a request, a database row or a browser.
 * Changing it requires a code change that is reviewed and deployed.
 *
 * A phone number here is an identifier chosen by the owner. It is not a verified phone number:
 * no SMS is sent. Sign-in also requires the TOTP code from that administrator's authenticator app.
 */
export interface AdminIdentity {
  readonly id: string;
  readonly phoneE164: string;
  /** Name of the environment variable holding this administrator's base32 TOTP secret. */
  readonly totpSecretEnv: string;
}

export const ADMIN_IDENTITIES: readonly AdminIdentity[] = Object.freeze([
  Object.freeze({ id: "admin-1", phoneE164: "+919000000001", totpSecretEnv: "ADMIN_TOTP_SECRET_1" }),
  Object.freeze({ id: "admin-2", phoneE164: "+919000000002", totpSecretEnv: "ADMIN_TOTP_SECRET_2" }),
]);

/** Returns the administrator for a phone number, or undefined. Accepts any format that normaliseIndianMobile accepts. */
export function findAdminByPhone(rawPhone: unknown): AdminIdentity | undefined {
  if (typeof rawPhone !== "string") return undefined;
  const canonical = normaliseIndianMobile(rawPhone);
  if (!canonical) return undefined;
  return ADMIN_IDENTITIES.find((admin) => admin.phoneE164 === canonical);
}

export function isAllowedAdminId(id: string): boolean {
  return ADMIN_IDENTITIES.some((admin) => admin.id === id);
}

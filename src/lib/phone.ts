/**
 * Indian mobile number handling. Pure functions, safe in the browser and on the server.
 *
 * Accepts: +91 98765 43210, 91 9876543210, 09876543210, 9876543210 (spaces, dashes and brackets are ignored).
 * Returns the canonical E.164 form (+919876543210) or null. Indian mobile numbers start with 6, 7, 8 or 9.
 */
export function normaliseIndianMobile(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const compact = raw.replace(/[\s\-()]/g, "");
  let national: string | null = null;

  if (/^\+91\d{10}$/.test(compact)) national = compact.slice(3);
  else if (/^91\d{10}$/.test(compact)) national = compact.slice(2);
  else if (/^0\d{10}$/.test(compact)) national = compact.slice(1);
  else if (/^\d{10}$/.test(compact)) national = compact;

  if (!national || !/^[6-9]\d{9}$/.test(national)) return null;
  return `+91${national}`;
}

/** Masks a number for display, for example +91 98XXXX X210. Used on screens that should not show the full number. */
export function maskPhone(e164: string): string {
  const national = e164.replace(/^\+91/, "");
  if (national.length !== 10) return "••••••";
  return `+91 ${national.slice(0, 2)}••••${national.slice(-3)}`;
}

import { describe, expect, it } from "vitest";
import { base32Decode, matchTotp, totpCode } from "@/server/totp";

// RFC 6238 Appendix B test secret: ASCII "12345678901234567890".
const RFC_SECRET_B32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");

describe("TOTP (RFC 6238)", () => {
  it("decodes base32 secrets", () => {
    expect(base32Decode(RFC_SECRET_B32).equals(RFC_SECRET)).toBe(true);
    expect(base32Decode("gezd gnbv gy3t qojq").equals(RFC_SECRET.subarray(0, 10))).toBe(true);
  });

  it("rejects malformed base32", () => {
    expect(() => base32Decode("NOT*VALID!")).toThrow();
    expect(() => base32Decode("")).toThrow();
  });

  // Six-digit values of the RFC 6238 SHA-1 vectors (the RFC lists eight digits).
  const vectors: [number, string][] = [
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ];
  it.each(vectors)("matches the RFC vector at time %i", (time, expected) => {
    const step = Math.floor(time / 30);
    expect(totpCode(RFC_SECRET, step)).toBe(expected);
  });

  it("accepts the current code and reports its step", () => {
    const now = 1234567890 * 1000;
    const step = Math.floor(now / 30000);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step), now)).toBe(step);
  });

  it("accepts one step either side for clock drift, but not two", () => {
    const now = 1234567890 * 1000;
    const step = Math.floor(now / 30000);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now)).toBeNull();
  });

  it("rejects codes that are not exactly six digits", () => {
    const now = 1234567890 * 1000;
    expect(matchTotp(RFC_SECRET, "12345", now)).toBeNull();
    expect(matchTotp(RFC_SECRET, "1234567", now)).toBeNull();
    expect(matchTotp(RFC_SECRET, "12a456", now)).toBeNull();
    expect(matchTotp(RFC_SECRET, "", now)).toBeNull();
  });

  it("never accepts a fixed development code such as 1519", () => {
    // The brief asks for 1519 as a login code; it must not work without the administrator's TOTP secret.
    for (let t = 0; t < 40; t++) {
      const now = 1234567890 * 1000 + t * 30000;
      expect(matchTotp(RFC_SECRET, "001519", now)).toBeNull();
      expect(matchTotp(RFC_SECRET, "1519", now)).toBeNull();
    }
  });
});

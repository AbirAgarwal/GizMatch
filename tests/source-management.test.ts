import { describe, expect, it } from "vitest";
import { fieldProvenance, validateSourceInput, validateSourceUrl, sourceFieldsFor } from "@/lib/source-management";

const TODAY = "2026-12-28";
const allowed = sourceFieldsFor("smartphones").map((f) => f.key);
const good = {
  url: "https://www.oneplus.in/nord-ce4-5g/specs",
  title: "OnePlus India: Nord CE4 5G specifications",
  sourceType: "manufacturer",
  fields: ["processor", "battery_mah"],
  checkedOn: "2026-12-28",
  notes: "Checked the spec table",
};

describe("source URL rules", () => {
  it("accepts a real https page", () => {
    expect(validateSourceUrl("https://www.gsmarena.com/x.php").ok).toBe(true);
  });
  it("refuses http, logins, bare IP addresses, placeholder hosts and malformed text", () => {
    expect(validateSourceUrl("http://www.gsmarena.com/x.php").ok).toBe(false);
    expect(validateSourceUrl("https://user:pw@www.gsmarena.com/").ok).toBe(false);
    expect(validateSourceUrl("https://192.168.0.1/spec").ok).toBe(false);
    expect(validateSourceUrl("https://example.com/spec").ok).toBe(false);
    expect(validateSourceUrl("https://localhost:3000/spec").ok).toBe(false);
    expect(validateSourceUrl("not a url").ok).toBe(false);
    expect(validateSourceUrl("").ok).toBe(false);
  });
});

describe("source association validation", () => {
  it("accepts a complete, real source", () => {
    const r = validateSourceInput(good, allowed, TODAY);
    expect(r.ok).toBe(true);
  });
  it("refuses a missing source type rather than guessing one", () => {
    expect(validateSourceInput({ ...good, sourceType: undefined }, allowed, TODAY).ok).toBe(false);
  });
  it("refuses placeholder names", () => {
    expect(validateSourceInput({ ...good, title: "TBD source" }, allowed, TODAY).ok).toBe(false);
    expect(validateSourceInput({ ...good, title: "ab" }, allowed, TODAY).ok).toBe(false);
  });
  it("refuses a verification date in the future or not a real date", () => {
    expect(validateSourceInput({ ...good, checkedOn: "2027-01-01" }, allowed, TODAY).ok).toBe(false);
    expect(validateSourceInput({ ...good, checkedOn: "2026-02-30" }, allowed, TODAY).ok).toBe(false);
  });
  it("requires at least one field, and refuses fields outside the category", () => {
    expect(validateSourceInput({ ...good, fields: [] }, allowed, TODAY).ok).toBe(false);
    expect(validateSourceInput({ ...good, fields: ["battery_wh"] }, allowed, TODAY).ok).toBe(false);
  });
  it("refuses over-long notes", () => {
    expect(validateSourceInput({ ...good, notes: "x".repeat(501) }, allowed, TODAY).ok).toBe(false);
  });
});

describe("field provenance", () => {
  it("marks a field verified only when an official source and an independent publication both cover it", () => {
    const links = [
      { fields: ["battery_mah"], sourceType: "manufacturer" as const },
      { fields: ["battery_mah"], sourceType: "independent_publication" as const },
    ];
    expect(fieldProvenance(["battery_mah"], links).battery_mah).toBe("verified");
  });
  it("marks a field single-source when only one kind of source covers it", () => {
    const links = [{ fields: ["battery_mah"], sourceType: "manufacturer" as const }];
    expect(fieldProvenance(["battery_mah"], links).battery_mah).toBe("single-source");
  });
  it("never marks an unsupported field as verified", () => {
    const links = [{ fields: ["battery_mah"], sourceType: "manufacturer" as const }];
    expect(fieldProvenance(["battery_mah", "charging_w"], links).charging_w).toBe("unsupported");
  });
  it("does not count an unclassified source as independent or official", () => {
    const links = [
      { fields: ["battery_mah"], sourceType: null },
      { fields: ["battery_mah"], sourceType: "manufacturer" as const },
    ];
    expect(fieldProvenance(["battery_mah"], links).battery_mah).toBe("single-source");
  });
  it("treats a source recorded with no fields as covering the whole record", () => {
    const links = [{ fields: [], sourceType: "independent_publication" as const }, { fields: [], sourceType: "manufacturer" as const }];
    expect(fieldProvenance(["launchedOn", "battery_mah"], links)).toEqual({ launchedOn: "verified", battery_mah: "verified" });
  });
});

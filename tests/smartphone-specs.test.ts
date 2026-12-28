import { describe, expect, it } from "vitest";
import { validateSmartphoneSpecs } from "@/lib/smartphone-specs";

describe("smartphone specification validation", () => {
  it("treats empty fields as unknown, not as zero or a guess", () => {
    const r = validateSmartphoneSpecs({ battery_mah: "", ram_gb: null });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.battery_mah).toBeNull();
      expect(r.value.ram_gb).toBeNull();
      expect(r.value.refresh_hz).toBeNull();
    }
  });

  it("accepts numbers given as text and converts them", () => {
    const r = validateSmartphoneSpecs({ battery_mah: "5000", display_in: "6.7" });
    expect(r.ok && r.value.battery_mah).toBe(5000);
    expect(r.ok && r.value.display_in).toBe(6.7);
  });

  it("refuses a field that is not a smartphone specification", () => {
    const r = validateSmartphoneSpecs({ battery_wh: 52 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("not a smartphone specification");
  });

  it("refuses out-of-range numbers and non-numeric numbers", () => {
    expect(validateSmartphoneSpecs({ battery_mah: 50 }).ok).toBe(false);
    expect(validateSmartphoneSpecs({ battery_mah: 99999 }).ok).toBe(false);
    expect(validateSmartphoneSpecs({ ram_gb: "lots" }).ok).toBe(false);
    expect(validateSmartphoneSpecs({ ram_gb: Number.NaN }).ok).toBe(false);
  });

  it("requires a yes or no for boolean fields", () => {
    expect(validateSmartphoneSpecs({ wireless_charging: "yes" }).ok).toBe(false);
    const r = validateSmartphoneSpecs({ wireless_charging: false });
    expect(r.ok && r.value.wireless_charging).toBe(false);
  });

  it("restricts fixed-list fields to their allowed values", () => {
    expect(validateSmartphoneSpecs({ processor_family: "Kirin" }).ok).toBe(false);
    expect(validateSmartphoneSpecs({ processor_family: "Snapdragon" }).ok).toBe(true);
    expect(validateSmartphoneSpecs({ os: "Windows" }).ok).toBe(false);
  });

  it("rejects over-long text", () => {
    expect(validateSmartphoneSpecs({ processor: "x".repeat(201) }).ok).toBe(false);
  });
});

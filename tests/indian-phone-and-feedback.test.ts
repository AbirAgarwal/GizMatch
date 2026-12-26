import { describe, expect, it } from "vitest";
import { maskPhone, normaliseIndianMobile } from "@/lib/phone";
import { validateFeedback } from "@/lib/feedback";
import { validateAnalyticsEvent } from "@/lib/analytics";

const good = {
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  email: "",
  category: "missing_product",
  message: "Please add the Pixel 9a to the catalogue.",
  consent: true,
  website: "",
};

describe("Indian mobile numbers", () => {
  it.each([
    ["+91 98765 43210", "+919876543210"],
    ["+919876543210", "+919876543210"],
    ["91 9876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["9876543210", "+919876543210"],
    ["(+91) 987-654-3210", "+919876543210"],
  ])("accepts %s", (input, canonical) => {
    expect(normaliseIndianMobile(input)).toBe(canonical);
  });

  it.each(["+14155552671", "5876543210", "98765432", "98765432100", "+91 5876543210", "abc", "", "+9198765432101"])(
    "rejects %s",
    (input) => {
      expect(normaliseIndianMobile(input)).toBeNull();
    }
  );

  it("masks a number for display", () => {
    expect(maskPhone("+919876543210")).toBe("+91 98••••210");
  });
});

describe("feedback validation", () => {
  it("accepts a complete submission and canonicalises the phone number", () => {
    const result = validateFeedback(good);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.phone).toBe("+919876543210");
  });

  it("requires name, phone, category, message and consent", () => {
    const result = validateFeedback({ ...good, fullName: "", phone: "", category: "", message: "", consent: false });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(["category", "consent", "fullName", "message", "phone"]);
    }
  });

  it("treats email as optional but validates it when given", () => {
    expect(validateFeedback({ ...good, email: "" }).ok).toBe(true);
    const bad = validateFeedback({ ...good, email: "not-an-email" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.email).toBeDefined();
  });

  it("refuses an unknown category", () => {
    expect(validateFeedback({ ...good, category: "marketing" }).ok).toBe(false);
  });

  it("refuses names containing markup characters", () => {
    expect(validateFeedback({ ...good, fullName: "<script>alert(1)</script>" }).ok).toBe(false);
  });

  it("enforces message length limits", () => {
    expect(validateFeedback({ ...good, message: "short" }).ok).toBe(false);
    expect(validateFeedback({ ...good, message: "x".repeat(2001) }).ok).toBe(false);
  });

  it("refuses non-object bodies", () => {
    expect(validateFeedback(null).ok).toBe(false);
    expect(validateFeedback("text").ok).toBe(false);
    expect(validateFeedback([]).ok).toBe(false);
  });
});

describe("analytics validation", () => {
  const session = "11111111-2222-4333-8444-555555555555";

  it("accepts a product view", () => {
    const e = validateAnalyticsEvent({ sessionId: session, eventType: "product_view", path: "/product/x", productSlug: "x" });
    expect(e?.productSlug).toBe("x");
  });

  it("refuses a product view without a product", () => {
    expect(validateAnalyticsEvent({ sessionId: session, eventType: "product_view", path: "/p" })).toBeNull();
  });

  it("refuses paths that carry query strings, which may contain search terms", () => {
    expect(validateAnalyticsEvent({ sessionId: session, eventType: "page_view", path: "/search?q=phone" })).toBeNull();
  });

  it("refuses an unknown event type or a malformed session id", () => {
    expect(validateAnalyticsEvent({ sessionId: session, eventType: "click", path: "/" })).toBeNull();
    expect(validateAnalyticsEvent({ sessionId: "not-a-uuid", eventType: "page_view", path: "/" })).toBeNull();
  });
});

import { normaliseIndianMobile } from "@/lib/phone";

/** Version of the consent wording shown next to the checkbox. Stored with each submission. */
export const FEEDBACK_CONSENT_VERSION = "2026-12-26";

export const FEEDBACK_CATEGORIES = [
  { value: "website_experience", label: "Website experience" },
  { value: "missing_product", label: "Missing product" },
  { value: "incorrect_product_info", label: "Incorrect product information" },
  { value: "missing_category", label: "Missing product category" },
  { value: "search", label: "Search experience" },
  { value: "recommendations", label: "Recommendations" },
  { value: "comparison", label: "Comparison experience" },
  { value: "general", label: "General suggestion" },
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["value"];

export function categoryLabel(value: string): string {
  return FEEDBACK_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export interface FeedbackInput {
  fullName: string;
  phone: string; // canonical +91 form
  email: string | null;
  category: FeedbackCategory;
  message: string;
  consent: true;
}

export type FeedbackValidation =
  | { ok: true; value: FeedbackInput }
  | { ok: false; errors: Partial<Record<"fullName" | "phone" | "email" | "category" | "message" | "consent" | "form", string>> };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CATEGORY_VALUES = new Set<string>(FEEDBACK_CATEGORIES.map((c) => c.value));
const MAX_MESSAGE = 2000;
const MAX_NAME = 100;

/** Validates untrusted input from the browser or any other client. Never trust the client-side check alone. */
export function validateFeedback(body: unknown): FeedbackValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, errors: { form: "The feedback could not be read. Please try again." } };
  }
  const b = body as Record<string, unknown>;
  const errors: Partial<Record<"fullName" | "phone" | "email" | "category" | "message" | "consent", string>> = {};

  const fullName = typeof b.fullName === "string" ? b.fullName.trim().replace(/\s+/g, " ") : "";
  if (fullName.length < 2) errors.fullName = "Please enter your full name (at least 2 characters).";
  else if (fullName.length > MAX_NAME) errors.fullName = `Please keep your name under ${MAX_NAME} characters.`;
  else if (/[<>{}\[\]\\\/=`]/.test(fullName)) errors.fullName = "Please use letters only, without symbols such as < > / \\.";

  const phone = typeof b.phone === "string" ? normaliseIndianMobile(b.phone) : null;
  if (!phone) errors.phone = "Enter a valid 10-digit Indian mobile number, for example +91 98765 43210.";

  let email: string | null = null;
  if (typeof b.email === "string" && b.email.trim() !== "") {
    const candidate = b.email.trim().toLowerCase();
    if (candidate.length > 254 || !EMAIL.test(candidate)) errors.email = "Enter a valid email address, or leave this blank.";
    else email = candidate;
  }

  const category = typeof b.category === "string" && CATEGORY_VALUES.has(b.category) ? (b.category as FeedbackCategory) : null;
  if (!category) errors.category = "Choose the category that best fits your feedback.";

  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (message.length < 10) errors.message = "Please write at least 10 characters so we can understand your feedback.";
  else if (message.length > MAX_MESSAGE) errors.message = `Please keep your message under ${MAX_MESSAGE} characters.`;

  if (b.consent !== true) errors.consent = "Please confirm that you have read and agree to the Privacy Policy.";

  if (Object.keys(errors).length > 0 || !phone || !category) {
    return { ok: false, errors };
  }
  return { ok: true, value: { fullName, phone, email, category, message, consent: true } };
}

"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { FEEDBACK_CATEGORIES, validateFeedback } from "@/lib/feedback";

type FieldName = "fullName" | "phone" | "email" | "category" | "message" | "consent" | "form";
type Errors = Partial<Record<FieldName, string>>;

interface Values {
  fullName: string;
  phone: string;
  email: string;
  category: string;
  message: string;
  consent: boolean;
  website: string; // honeypot, must stay empty
}

const EMPTY: Values = { fullName: "", phone: "", email: "", category: "", message: "", consent: false, website: "" };

export function FeedbackForm() {
  const ids = {
    name: useId(), phone: useId(), email: useId(), category: useId(), message: useId(), consent: useId(),
  };
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "saved" | "failed">("idle");
  const [notice, setNotice] = useState("");

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const check = validateFeedback(values);
    if (!check.ok) {
      setErrors(check.errors);
      const first = Object.keys(check.errors)[0] as FieldName | undefined;
      const fieldIds: Partial<Record<FieldName, string>> = {
        fullName: ids.name, phone: ids.phone, email: ids.email, category: ids.category, message: ids.message, consent: ids.consent,
      };
      if (first && fieldIds[first]) document.getElementById(fieldIds[first]!)?.focus();
      return;
    }
    setErrors({});
    setState("sending");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(values),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; errors?: Errors };

      // The success message is shown only for a 201 response, which the server sends after the database accepted the row.
      if (response.status === 201 && data.ok) {
        setState("saved");
        setValues(EMPTY);
        return;
      }
      if (response.status === 422 && data.errors) {
        setErrors(data.errors);
        setState("idle");
        return;
      }
      setState("failed");
      setNotice(data.error ?? "Your feedback was not sent. Please try again.");
    } catch {
      setState("failed");
      setNotice("Network problem. Your feedback was not sent. Please check your connection and try again.");
    }
  }

  if (state === "saved") {
    return (
      <div role="status" className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-xl font-bold">Thank you. Your feedback has been saved.</h2>
        <p className="mt-2 text-muted">
          We may contact you on the phone number you gave, only if we need to follow up on your submission.
        </p>
        <button type="button" onClick={() => setState("idle")} className="mt-5 rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-surface-2">
          Send another message
        </button>
      </div>
    );
  }

  const describe = (id: string, key: FieldName) => (errors[key] ? `${id}-error` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5" aria-label="Feedback form">
      <p className="text-sm text-muted">Fields marked <span aria-hidden="true">*</span><span className="sr-only">required</span> are required.</p>

      {(errors.form || state === "failed") && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {errors.form ?? notice}
        </div>
      )}

      <div className="grid gap-1.5">
        <label htmlFor={ids.name} className="text-sm font-semibold">Full name <span aria-hidden="true">*</span></label>
        <input
          id={ids.name}
          name="fullName"
          autoComplete="name"
          required
          value={values.fullName}
          onChange={(e) => set("fullName", e.target.value)}
          aria-invalid={!!errors.fullName}
          aria-describedby={describe(ids.name, "fullName")}
          className="rounded-xl border border-line bg-page px-3 py-2.5"
        />
        {errors.fullName && <p id={`${ids.name}-error`} className="text-sm text-red-700 dark:text-red-300">{errors.fullName}</p>}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={ids.phone} className="text-sm font-semibold">Phone number (India) <span aria-hidden="true">*</span></label>
        <input
          id={ids.phone}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="+91 98765 43210"
          required
          value={values.phone}
          onChange={(e) => set("phone", e.target.value)}
          aria-invalid={!!errors.phone}
          aria-describedby={`${ids.phone}-help ${describe(ids.phone, "phone") ?? ""}`.trim()}
          className="rounded-xl border border-line bg-page px-3 py-2.5"
        />
        <p id={`${ids.phone}-help`} className="text-xs text-muted">A 10-digit Indian mobile number. We do not send OTPs or marketing messages.</p>
        {errors.phone && <p id={`${ids.phone}-error`} className="text-sm text-red-700 dark:text-red-300">{errors.phone}</p>}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={ids.email} className="text-sm font-semibold">Email address <span className="font-normal text-muted">(optional)</span></label>
        <input
          id={ids.email}
          name="email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(e) => set("email", e.target.value)}
          aria-invalid={!!errors.email}
          aria-describedby={describe(ids.email, "email")}
          className="rounded-xl border border-line bg-page px-3 py-2.5"
        />
        {errors.email && <p id={`${ids.email}-error`} className="text-sm text-red-700 dark:text-red-300">{errors.email}</p>}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={ids.category} className="text-sm font-semibold">Feedback category <span aria-hidden="true">*</span></label>
        <select
          id={ids.category}
          name="category"
          required
          value={values.category}
          onChange={(e) => set("category", e.target.value)}
          aria-invalid={!!errors.category}
          aria-describedby={describe(ids.category, "category")}
          className="rounded-xl border border-line bg-page px-3 py-2.5"
        >
          <option value="">Choose a category</option>
          {FEEDBACK_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        {errors.category && <p id={`${ids.category}-error`} className="text-sm text-red-700 dark:text-red-300">{errors.category}</p>}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={ids.message} className="text-sm font-semibold">Your feedback <span aria-hidden="true">*</span></label>
        <textarea
          id={ids.message}
          name="message"
          rows={5}
          maxLength={2000}
          required
          value={values.message}
          onChange={(e) => set("message", e.target.value)}
          aria-invalid={!!errors.message}
          aria-describedby={`${ids.message}-count ${describe(ids.message, "message") ?? ""}`.trim()}
          className="rounded-xl border border-line bg-page px-3 py-2.5"
        />
        <p id={`${ids.message}-count`} className="text-xs text-muted">{values.message.length} of 2000 characters</p>
        {errors.message && <p id={`${ids.message}-error`} className="text-sm text-red-700 dark:text-red-300">{errors.message}</p>}
      </div>

      {/* Honeypot: hidden from people and screen readers. Filled in only by automated form fillers. */}
      <div className="absolute -left-[10000px] h-0 w-0 overflow-hidden" aria-hidden="true">
        <label htmlFor="website-field">Website</label>
        <input id="website-field" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set("website", e.target.value)} />
      </div>

      <section aria-labelledby="privacy-heading" className="rounded-2xl border border-line bg-surface p-5">
        <h2 id="privacy-heading" className="text-base font-bold">Your Privacy Matters to Us.</h2>
        <div className="mt-3 grid gap-3 text-sm text-muted">
          <p>Your name and phone number are collected only to help us understand your feedback and contact you regarding your submission when necessary.</p>
          <p>Your personal information will never be publicly displayed, sold, or shared with third parties for advertising, marketing, or promotional calls or messages.</p>
          <p>Access to your information is restricted to authorised GizMatch administrators. Our hosting and database providers may process information only as necessary to provide the service.</p>
          <p>We take reasonable security measures to protect your information.</p>
        </div>

        <div className="mt-5 flex items-start gap-3">
          <input
            id={ids.consent}
            type="checkbox"
            name="consent"
            checked={values.consent}
            onChange={(e) => set("consent", e.target.checked)}
            required
            aria-invalid={!!errors.consent}
            aria-describedby={describe(ids.consent, "consent")}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <div>
            <label htmlFor={ids.consent} className="text-sm font-medium">
              I understand and agree to the GizMatch{" "}
              <Link href="/privacy" className="font-semibold underline" target="_blank" rel="noopener">Privacy Policy</Link>.
              <span aria-hidden="true"> *</span>
            </label>
            {errors.consent && <p id={`${ids.consent}-error`} className="mt-1 text-sm text-red-700 dark:text-red-300">{errors.consent}</p>}
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={state === "sending"}
          className="rounded-full bg-electric px-6 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {state === "sending" ? "Sending…" : "Submit Feedback"}
        </button>
        <p className="text-xs text-muted">This form confirms success only after your feedback has been saved.</p>
      </div>
    </form>
  );
}

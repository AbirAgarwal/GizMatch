"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CategoryId, Product, RecommendationResult } from "@/types";
import { getBrandName, getBrandsForCategory, getCategory, getProducts } from "@/lib/data";
import { QUESTIONNAIRES, visibleQuestions, type Answers, type Question } from "@/lib/questionnaires";
import { recommend } from "@/lib/recommend";
import { sendAnalyticsEvent } from "@/lib/analytics-client";
import { RecommendationResults } from "@/components/RecommendationResults";
import { ButtonLink } from "@/components/common";

interface Props {
  categoryId: CategoryId;
}

function answerLabel(q: Question, value: string | string[] | undefined): string {
  if (value === undefined || (Array.isArray(value) && value.length === 0)) return "Skipped";
  if (q.kind === "budget") {
    return q.options?.find((o) => o.value === value)?.label ?? String(value);
  }
  if (q.kind === "brand") {
    const ids = Array.isArray(value) ? value : [value];
    return ids.map((b) => getBrandName(b)).join(", ");
  }
  const text = q.options?.find((o) => o.value === value)?.label;
  return text ?? String(value);
}

export function QuestionnaireWizard({ categoryId }: Props) {
  const config = QUESTIONNAIRES[categoryId];
  const category = getCategory(categoryId);
  const brands = useMemo(() => getBrandsForCategory(categoryId), [categoryId]);
  const products = getProducts();

  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<RecommendationResult | null>(null);

  const questions = visibleQuestions(config, answers);
  const finished = result !== null;
  const current = questions[step];
  const total = questions.length;
  const progress = finished ? 100 : Math.round((step / total) * 100);

  const setAnswer = (id: string, value: string | string[] | undefined) => {
    setAnswers((a) => ({ ...a, [id]: value }));
  };

  const goNext = (skipping = false) => {
    if (!current) return;
    if (skipping) setAnswer(current.id, undefined);
    if (step + 1 >= questions.length) {
      const finalAnswers = skipping ? { ...answers, [current.id]: undefined } : answers;
      setResult(recommend(categoryId, finalAnswers, products));
      sendAnalyticsEvent(window, { eventType: "recommendation_completed", categorySlug: categoryId, path: window.location.pathname });
    } else {
      setStep(step + 1);
    }
  };

  const restart = () => {
    setAnswers({});
    setStep(0);
    setResult(null);
  };

  const editStep = (index: number) => {
    setResult(null);
    setStep(index);
  };

  const currentValue = current ? answers[current.id] : undefined;
  const canContinue = (() => {
    if (!current) return false;
    if (current.optional) return true;
    if (Array.isArray(currentValue)) return currentValue.length > 0;
    return typeof currentValue === "string" && currentValue !== "";
  })();

  if (!category) return null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-3xl border border-line bg-surface p-5 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-accent">{category.name} advisor</p>
          <button type="button" onClick={restart} className="text-sm font-semibold text-muted hover:text-ink hover:underline">
            Restart
          </button>
        </div>

        <div className="mt-4" aria-label="Progress">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{finished ? "Your matches" : `Question ${Math.min(step + 1, total)} of ${total}`}</span>
            <span>{progress}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-electric transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Answered history (conversation so far) */}
        {questions.slice(0, finished ? questions.length : step).length > 0 && (
          <ol className="mt-6 grid gap-3" aria-label="Your answers so far">
            {questions.slice(0, finished ? questions.length : step).map((q, i) => (
              <li key={q.id} className="flex flex-wrap items-start justify-between gap-2 rounded-2xl bg-page px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="text-muted">{q.prompt}</p>
                  <p className="mt-0.5 font-semibold text-ink">{answerLabel(q, answers[q.id])}</p>
                </div>
                <button type="button" onClick={() => editStep(i)} className="min-h-9 rounded-full px-3 text-xs font-semibold text-accent hover:bg-surface-2">
                  Change
                </button>
              </li>
            ))}
          </ol>
        )}

        {!finished && current && (
          <div className="mt-6">
            <div className="rounded-2xl bg-surface-2 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-accent2">Advisor</p>
              <h2 className="mt-1 text-xl font-bold leading-snug">{current.prompt}</h2>
              {current.help && <p className="mt-1 text-sm text-muted">{current.help}</p>}
              {current.optional && <p className="mt-1 text-xs font-semibold text-muted">Optional</p>}
            </div>

            <div className="mt-5">
              {current.kind === "brand" ? (
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">{current.prompt}</legend>
                  {brands.map((b) => {
                    const selected = Array.isArray(currentValue) && currentValue.includes(b.id);
                    return (
                      <label key={b.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 text-sm font-semibold ${selected ? "border-electric bg-electric/10" : "border-line bg-page hover:border-electric"}`}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[#2563EB]"
                          checked={selected}
                          onChange={() => {
                            const arr = Array.isArray(currentValue) ? currentValue : [];
                            setAnswer(current.id, selected ? arr.filter((x) => x !== b.id) : [...arr, b.id]);
                          }}
                        />
                        {b.name}
                      </label>
                    );
                  })}
                </fieldset>
              ) : (
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">{current.prompt}</legend>
                  {(current.options ?? []).map((opt) => {
                    const selected = currentValue === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${selected ? "border-electric bg-electric/10 font-semibold" : "border-line bg-page hover:border-electric"}`}
                      >
                        <input
                          type="radio"
                          name={current.id}
                          value={opt.value}
                          checked={selected}
                          onChange={() => setAnswer(current.id, opt.value)}
                          className="h-4 w-4 accent-[#2563EB]"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0}
                className="min-h-11 rounded-full px-4 text-sm font-semibold text-muted hover:text-ink disabled:opacity-40"
              >
                ← Back
              </button>
              <div className="flex items-center gap-2">
                {current.optional && (
                  <button type="button" onClick={() => goNext(true)} className="min-h-11 rounded-full border border-line px-4 text-sm font-semibold hover:border-electric">
                    Skip
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => goNext(false)}
                  disabled={!canContinue}
                  className="min-h-11 rounded-full bg-electric px-6 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-muted/50"
                >
                  {step + 1 >= total ? "See my matches" : "Next"}
                </button>
              </div>
            </div>
          </div>
        )}

        {finished && result && (
          <div className="mt-6">
            <RecommendationResults result={result} categoryId={categoryId} />
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => editStep(Math.max(0, total - 1))} className="min-h-11 rounded-full border border-line px-5 text-sm font-semibold hover:border-electric">
                Change my answers
              </button>
              <button type="button" onClick={restart} className="min-h-11 rounded-full px-5 text-sm font-semibold text-muted hover:text-ink">
                Start again
              </button>
              <ButtonLink href={category.path} variant="ghost">Browse all {category.name.toLowerCase()}</ButtonLink>
            </div>
          </div>
        )}
      </div>

      <p className="mt-4 text-center text-xs text-muted">
        Recommendations are scored on the curated GizMatch dataset only. Match percentages reflect how well listed specifications fit your answers; they are not reviews or live prices.{" "}
        <Link href="/about" className="underline">How scoring works</Link>
      </p>
    </div>
  );
}

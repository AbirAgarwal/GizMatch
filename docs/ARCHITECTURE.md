# Architecture

GizMatch is a Next.js (App Router) application written in TypeScript with Tailwind CSS. Product pages are prerendered at build time from the catalogue snapshot. Search, filtering, sorting, comparison, recommendation, wishlist and location logic runs in the browser. Feedback, anonymous analytics and the administrator area run as server routes (see [Admin, feedback and analytics](ADMIN_AND_FEEDBACK.md)).

## Folder layout

```
src/
  app/                    Routes (App Router). Catalogue pages are static; `api/` and `admin/` are server-rendered; client islands are marked "use client".
    page.tsx              Homepage
    [category]/page.tsx   Category listing (/smartphones, /laptops, ...)
    product/[slug]/      Product detail page
    find/                 Find Your Perfect Match index and per-category questionnaire
    search/               Search results (client, reads ?q=)
    compare/              Comparison (client, reads LocalStorage)
    wishlist/             Wishlist (client, reads LocalStorage)
    about/                About GizMatch and TantraYantra attribution
    feedback/             Feedback form (server-validated, stored in Supabase)
    privacy/              Privacy Policy
    admin/                GizMatch Admin: sign-in, dashboard, feedback, audit log (server-guarded)
    api/                  Feedback, analytics and admin route handlers (Node.js runtime)
    sitemap.ts, robots.ts SEO files
  components/             UI. Shared presentation in common.tsx, icons.tsx; layout in Header/Footer.
  data/                   Structured JSON datasets (see PRODUCT_DATA.md)
  lib/                    Business logic, framework-independent where possible
    data.ts               Loads and indexes datasets; lookups by id/slug/category
    catalog.ts            Per-category filter definitions and specification groups
    filters.ts            Filter state, applyFilters, sortProducts, active chips
    search.ts             Tokeniser, fuzzy matching, ranking, autocomplete suggestions
    questionnaires.ts     Per-category question definitions with conditional visibility
    recommend.ts          Weighted scoring engine and budget handling
    storage.ts            LocalStorage persistence and React hooks (wishlist, compare, history, location, theme)
    format.ts             INR and date formatting
  types/index.ts          Shared TypeScript interfaces (Product, Brand, Category, Retailer, RetailerListing, Location, Recommendation, ...)
public/branding/          Approved logos and icons
tests/                    Vitest unit tests
docs/                     This documentation
```

## Rendering model

- Pages that depend only on the dataset (homepage, category, product, find, about) are prerendered to HTML at build time. Dynamic routes use `generateStaticParams`.
- Interactive islands (search box, filters, questionnaire, compare, wishlist, location, theme toggle) are client components that receive serialisable product data as props.
- `/search`, `/compare` and `/wishlist` read browser state, so they render their shell on the server and hydrate the data on the client. They are excluded from the sitemap and marked `noindex` where appropriate.

## Business logic is separate from UI

The `lib/` modules are plain TypeScript functions with unit tests. Components call them; they do not contain scoring, filtering or search rules. Example: `recommend(categoryId, answers, products)` returns a `RecommendationResult` that the UI renders without knowing how scores were computed.

## State

| State | Where | Persisted |
|---|---|---|
| Filters, sort, in-category search | `ProductBrowser` component state | No |
| Questionnaire answers and step | `QuestionnaireWizard` state | No (restart clears) |
| Wishlist | `gizmatch:wishlist` in LocalStorage | Yes, per browser |
| Comparison (max 3) | `gizmatch:compare` in LocalStorage | Yes, per browser |
| Search history (max 8) | `gizmatch:search-history` | Yes, per browser |
| Location (city + PIN) | `gizmatch:location` | Yes, per browser |
| Theme | `gizmatch:theme`; `.dark` class on `<html>` set by an inline script before paint | Yes, per browser |

Storage reads use `useSyncExternalStore`, so components re-render across tabs and across components when a value changes. Storage failures (quota, privacy mode) are caught and the UI keeps working for the session.

## Search

`searchProducts(query, categoryId?)`:

1. Normalise and tokenise the query (lower-case, accents removed, punctuation stripped; `WH-1000XM5` becomes `wh` and `1000xm5`).
2. For each product, every token must match at least one field. Field weights: name, model, keywords and brand (10) > category and spec values (5) > overview (2). Tokens of four or more characters may match a word within one edit (two for tokens of seven or more characters) (3).
3. Results are ranked by score, then popularity.

Autocomplete (`getSuggestions`) returns up to five product matches plus matching brands and categories.

## Filters and sorting

Each category declares its filters in `lib/catalog.ts`:

- `range`: "at least" a threshold (for example RAM 8 GB+).
- `select`: exact match.
- `boolean`: must be true.

Budget (minimum and maximum starting price), brand, availability status and verified-rating-only are common to every category. Filters are combined with AND. Sorting supports popularity, price low/high, newest and highest verified rating. Products without a verified rating sort after rated products.

## Recommendation engine

Each category has a questionnaire (`lib/questionnaires.ts`). Answers feed `buildCriteria(categoryId, answers)` in `lib/recommend.ts`, which returns weighted criteria. Each criterion evaluates a product to a score between 0 and 1, plus optional "why", "strength" and "weakness" text.

1. **Hard budget filter.** Only products whose starting price is at or below the budget are considered.
2. **Criteria.** Each criterion is applied only if the question was answered and is relevant (conditional logic). Examples: RAM need, battery expectation, screen size band, 120 Hz for gaming, preferred brand, required OS, 5G requirement, dedicated GPU for gaming or editing, stylus for notes, noise cancelling, ECG and SpO2 for health, console type and disc drive, mouse type and sensor DPI, SSD capacity and speed.
3. **Missing data is not a match.** If the dataset does not list a value needed for a criterion, the criterion scores 0 and the weakness reads "… is not listed in our dataset, so it cannot be confirmed".
4. **Value criterion.** When a budget is given, products well under the ceiling score higher (weight 0.7).
5. **Match %.** The weighted average of criterion scores, as a percentage. This is a fit measure against your answers, not a rating.
6. **Top three.** Products are sorted by match %, then popularity. If fewer than three products fit, the result says so explicitly rather than padding the list.

The engine is covered by tests that check, for example, that a dedicated-GPU need puts the gaming laptop first, that a 120 Hz need selects a 120 Hz phone, that brand and OS preferences are honoured, and that nothing above budget is recommended.

## Comparison

Products are compared as columns. When all products share a category, the table uses that category's specification groups. Across categories it shows only shared fields and says so. Rows where values differ are highlighted. For numeric specs where higher (or lower, for weight) is better, the best value is marked. The lowest reference price is marked as best value on price.

## Location

Selecting a city or entering a six-digit PIN stores the choice in LocalStorage. The UI states that retailer listings are national because the dataset does not contain city-specific prices or stock. Nothing in the app implies live location-based pricing.

## Extending later

The dataset is loaded in one place (`lib/data.ts`). Retailer listings are derived from `retailerIds` through `buildRetailerListings`, which is the single point to replace with an authorised feed later. To add a backend later, replace the imports in `lib/data.ts` with fetches and keep the same types.

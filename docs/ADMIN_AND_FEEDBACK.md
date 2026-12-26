# GizMatch Admin, feedback and analytics

GizMatch is one Next.js 15 application deployed as one Vercel project. The public site, the API routes and the administrator area at `/admin` all come from the same deployment. The database is Supabase Postgres, the same project the catalogue uses.

## What is built

| Area | Route | Status |
|---|---|---|
| Public feedback form | `/feedback` | Built. Name and Indian phone number are required. Success is shown only after the database confirms the row. |
| Feedback API | `POST /api/feedback` | Built. Same-origin only, honeypot, 5 submissions per hour per client, size limit. |
| Anonymous page analytics | `POST /api/analytics` | Built. Page and product or category views only. No IP, user agent or account is stored. Honours Global Privacy Control, Do Not Track and an on-page opt-out. |
| Privacy Policy | `/privacy` | Built. Describes the behaviour of the code. **Not reviewed by a lawyer.** |
| Administrator sign-in | `/admin/login`, `POST /api/admin/login` | Built. Phone allowlist plus RFC 6238 TOTP. |
| Dashboard | `/admin` | Built. Feedback counts by status, catalogue size, page views, sessions, product and category views for 7, 30 or 90 days. |
| Feedback management | `/admin/feedback` | Built. Filter, change status, edit internal notes, delete, export CSV. |
| Audit log | `/admin/audit` | Built. Append-only; the latest 200 entries are shown. |
| Product, variant, retailer and review management in admin | — | **Not built.** The catalogue is still managed through the Supabase migrations and `npm run catalog:import`. |

## Architecture

- **Hosting.** One Vercel project, built from this repository. `output: "export"` was removed from `next.config.ts`, so the product pages are still prerendered, and the feedback, analytics and admin routes run as Vercel Functions (Node.js runtime).
- **Database.** Supabase Postgres. The migration `supabase/migrations/20261226000000_feedback_analytics_admin.sql` adds the tables below. Row-level security is on for every new table, and the `anon` and `authenticated` roles have no privileges on them. The server connects with `DATABASE_URL`, which should be a dedicated role, not the service-role key or the owner.
- **Tables.** `feedback_submissions`, `analytics_events`, `admin_sessions` (token hashes only), `admin_totp_steps` (anti-replay), `rate_limits` (keyed IP hashes only), `admin_audit_log` (append-only trigger).
- **Server code.** `src/server/` holds the database client, TOTP, the allowlist, sessions, rate limiting, feedback and analytics storage, and the request guards. `src/lib/` holds the validation rules that both the browser and the server use.

## Administrator authentication

1. The two administrator phone numbers are read from the server-only variables `ADMIN_PHONE_1` and `ADMIN_PHONE_2` (see `src/server/admin-allowlist.ts`). They are not in source code, not in the client bundle and not in any repository file. The allowlist is rebuilt on each request and frozen, so no request, database row or browser input can add to it. A missing, invalid, or duplicated number removes that administrator. Changing a number takes effect on the next request, after the variable is changed in Vercel.
2. A sign-in needs the phone number **and** the 6-digit code from that administrator's authenticator app (RFC 6238, SHA-1, 30-second steps, one step of clock tolerance).
3. The TOTP secret for each administrator is read from `ADMIN_TOTP_SECRET_1` or `ADMIN_TOTP_SECRET_2`. If a secret is missing, sign-in is unavailable for that administrator. There is **no fixed or development code**, including 1519.
4. Each code is accepted once. The last accepted time step is stored and a code from the same or an earlier step is refused.
5. Limits: 5 failed attempts per administrator in 15 minutes lock that administrator out for the rest of the window, even with the correct code. 30 attempts per client in 15 minutes.
6. Every refusal returns the same message, so the response never reveals whether a phone number is on the allowlist.
7. A session lasts 8 hours. The token is random (256 bits), sent in an `HttpOnly`, `SameSite=Strict` cookie (`__Host-gizmatch_admin`, `Secure` in production). Only its SHA-256 hash is stored. Sign-out revokes the session on the server.
8. Every protected route checks the session on the server. Hiding a button or a page is never the protection.

**What this does not prove.** The phone number is an identifier, not a verified phone number. No SMS is sent, because SMS delivery needs a paid provider. Possession of the authenticator app is the factor. The numbers are not verified against SIM ownership.

## Feedback

- Required: full name, Indian mobile number (accepted as `+91 98765 43210`, `09876543210`, or `9876543210`; stored as `+919876543210`), category and message (10 to 2000 characters), and the Privacy Policy consent checkbox.
- Optional: email.
- The honeypot field `website` must stay empty.
- The server validates everything again. The browser check is only a convenience.
- The page shows success only after `POST /api/feedback` returns `201`, which the route sends after the insert has succeeded.
- Contact details are visible only in `/admin/feedback`, which requires a session. They are never in public pages, analytics or the audit log.

## Analytics

- The browser sends one event per navigation: `page_view`, `category_view` or `product_view`, with the path (no query string), the category or product slug, a coarse screen-width class (`mobile`, `tablet`, `desktop`), and a random ID that lives in `sessionStorage` for the tab.
- The server refuses any event with `Sec-GPC: 1` or `DNT: 1`, and never stores IP addresses or user agents.
- "Sessions" means distinct tab identifiers. This is not a count of people. Returning visitors cannot be measured without a persistent identifier, which the design deliberately avoids.
- Event types beyond page, category and product views (search, compare, wishlist, questionnaire, retailer click) are **not** recorded yet.

## Environment variables

See `.env.example`. In short:

| Variable | Scope | Notes |
|---|---|---|
| `DATABASE_URL` | Server | Postgres connection string for the app's role. |
| `DATABASE_CA_CERT` | Server | Optional PEM CA if the database chain is not trusted by default. Verification stays on. |
| `ADMIN_PHONE_1`, `ADMIN_PHONE_2` | Server | The two administrator phone numbers, for example `+91XXXXXXXXXX`. Must be different. Never commit them. |
| `ADMIN_TOTP_SECRET_1`, `ADMIN_TOTP_SECRET_2` | Server | Base32, 20 random bytes each, one per administrator. |
| `RATE_LIMIT_SECRET` | Server | 16+ characters. Required in production. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Used only for the catalogue build when `CATALOG_SOURCE` is not `json`. |

Local development can run with `CATALOG_SOURCE=json` and no database. Then feedback, analytics and admin return `503` and the public pages still work.

## Setting up production (manual steps)

These steps need your Supabase and Vercel accounts. They have not been done.

1. **Create a database role for the app.** In the Supabase SQL editor, as the project owner, create a role for the app and grant it only what it needs on the new tables (for example `select, insert, update, delete` on the five app tables and `usage` on the identity sequences). Do not use the service-role key in `DATABASE_URL`.
2. **Apply the migration.** Review `supabase/migrations/20261226000000_feedback_analytics_admin.sql`, then apply it with the Supabase CLI or the SQL editor. It has not been applied to any database.
3. **Enrol each administrator (one time, in person).**
   1. Choose the two phone numbers. Set `ADMIN_PHONE_1` and `ADMIN_PHONE_2` in Vercel as server-only variables, in Production. Use the exact number each administrator will sign in with.
   2. Generate a separate 20-byte random secret for each administrator, encode it in base32 (RFC 4648, no padding is needed), and set it as `ADMIN_TOTP_SECRET_1` or `ADMIN_TOTP_SECRET_2`. Use a password manager or a trusted local tool. Do not paste the secret into chat, a ticket or a commit.
   3. Add the same secret to that administrator's authenticator app, either by scanning a QR code made from an `otpauth://totp/` URI or by entering the key manually (SHA-1, 6 digits, 30 seconds).
   4. Check one code before relying on it: the app's current code should be accepted at `/admin/login` with that administrator's number.
   5. Record, outside the repository, who holds each secret and when it was set. Rotate a secret by replacing the variable and re-enrolling the app; the old code stops working at once.
4. **Set `RATE_LIMIT_SECRET`** to a random string of 16 or more characters.
5. **Set `DATABASE_URL`** in Vercel as a server-side variable. Do not prefix it with `NEXT_PUBLIC_`.
6. **Deploy** and sign in at `/admin/login`. Submit one test feedback entry from `/feedback` with a number you control, then confirm it appears in `/admin/feedback`, and delete it.
7. **Retention.** A daily Vercel Cron job calls `/api/cron/purge`, which runs `public.purge_expired_records()`. Set `CRON_SECRET` in Vercel. See `docs/PRIVACY_OPERATIONS.md`.

## Testing

- `npx vitest run tests/totp.test.ts tests/indian-phone-and-feedback.test.ts` covers TOTP against the RFC 6238 vectors, phone normalisation, and validation.
- `tests/db/admin-feedback-analytics.test.ts` runs the migration in an in-memory Postgres and covers RLS denial for public roles, the phone check, the append-only audit log, feedback and analytics storage, rate limits, sign-in (wrong code, expired code, replay, lockout, unknown phone, missing secret, fixed codes), logout, and session expiry.
- `tests/api/routes.test.ts` calls the real route handlers against the in-memory database. It covers cross-site refusal, honeypot, size and type limits, rate limits, GPC and DNT, sign-in cookie attributes, the generic refusal, forged and revoked cookies, protected PATCH and DELETE, audit entries, CSV formula neutralising, and logout.
- These tests use an in-memory database, not a live Supabase project. The live migration and a live sign-in have **not** been tested.

## Known limitations

- Product, variant, retailer and review management are not in the admin area.
- No SMS verification of phone numbers.
- Only two administrators; there is no role model beyond "administrator". The allowlist and session table are structured so roles can be added later.
- The public header and footer are hidden on `/admin`, but the admin shell is not a separate app.
- Retention runs through a daily Vercel Cron job that needs `CRON_SECRET`. Until the first successful run, old rows remain.
- The admin audit log is append-only at the database trigger level. Anyone with database owner access can still change the schema, so the owner role must stay tightly controlled.
- Feedback has no export to a secure store other than the CSV download, and the CSV contains personal data.
- The admin dates use India Standard Time, fixed on the server. Administrators in another time zone still see IST.

# Privacy operations

This is the operator's checklist for the personal data that GizMatch now holds. The public statement is `/privacy`. This document says how the promises in it are kept. **It has not been reviewed by a lawyer.**

## What is held and where

| Data | Table | Retention in code | How it is removed today |
|---|---|---|---|
| Feedback: name, phone, optional email, category, message, consent version, status, internal notes | `feedback_submissions` | Until deleted | Admin "Delete" button, or a direct SQL delete for a verified request |
| Anonymous page events: path, product or category slug, screen-width class, tab ID, time | `analytics_events` | 180 days, in `purge_expired_records()` | **Only when the purge runs. Not scheduled yet.** |
| Keyed hash of client IP for rate limits | `rate_limits` | One day after the window closes, in `purge_expired_records()` | Same as above |
| Administrator session token hashes | `admin_sessions` | Expire after 8 hours; purged one day after expiry | Same as above |
| Last accepted TOTP step per administrator | `admin_totp_steps` | Kept (one row per administrator) | Not needed |
| Administrative audit entries | `admin_audit_log` | Kept | Append-only. Not removed by the application. |

Nothing else is stored server-side. Browser storage (wishlist, compare, location, search history, theme, analytics opt-out) never leaves the device.

## Deletion requests

The privacy notice tells people to send requests through the feedback form. When a request arrives:

1. Confirm the person's identity before acting. Ask the question that only the submitter could answer, or match the phone number they used on the form. Do not disclose anything to an unverified person.
2. Find the submission(s) in `/admin/feedback` or with `select id, created_at from public.feedback_submissions where phone_e164 = '+91...'`.
3. Delete them with the admin "Delete" button. This writes an audit entry without the contents.
4. Check whether the same person also has feedback under another number, and delete that too if it is clearly theirs.
5. Keep a record of the request and the date you completed it, without copying the personal data into it.

Access requests work the same way, but send a copy of the record through a channel the person can trust. Do not send it by email unless the person's address is known.

## Scheduling retention

`public.purge_expired_records()` deletes analytics older than 180 days, sessions expired more than a day ago, and rate-limit windows that closed more than a day ago.

It is called daily by a Vercel Cron job, set in `vercel.json`:

- **Route:** `GET /api/cron/purge` (`src/app/api/cron/purge/route.ts`), scheduled at 21:30 UTC (03:00 IST).
- **Authentication:** Vercel sends `Authorization: Bearer <CRON_SECRET>`. The route refuses any other request with 401, and returns 503 if `CRON_SECRET` is missing or shorter than 16 characters.
- **Setup:** set `CRON_SECRET` in Vercel as a server-only variable, in Production. Generate it with a password manager or a trusted local tool. Do not commit it.
- **Plan limits:** Vercel Hobby allows cron jobs to run at most once per day, at a time within the scheduled hour. Vercel describes Cron Jobs as a legacy feature that will move to Schedules, so check the setup again when that migration is announced. Check the current limits before relying on the schedule.
- **Verify:** after deployment, open the Vercel project's Cron Jobs page and confirm the last run succeeded. Then check that `analytics_events` contains no rows older than 180 days.

The schedule has not run yet. It runs only after a deployment that includes `vercel.json` and `CRON_SECRET`. Until that first successful run, the 180-day statement in the privacy notice applies to the schedule, not to the data already stored.

## Retention of feedback

The notice says feedback is kept until it is deleted or no longer needed, and reviewed periodically. There is no automatic deletion. Review the list every six months and delete items that are resolved and no longer needed. Record the review date.

## Things the code does not do

- It does not verify phone numbers or email addresses.
- It does not send any marketing or other messages.
- It does not share data with third parties, apart from the hosting and database providers.
- It does not keep IP addresses or user agents in its own tables. The hosting provider may keep standard request logs under its own terms.
- It does not provide a per-person export. The admin CSV export is for all submissions, and it must be handled as personal data.

## Items for professional review

- Whether GizMatch must register as a data fiduciary or meet other obligations under the Digital Personal Data Protection Act, 2023 and its rules, once they are in force.
- Whether the consent wording, the children's paragraph, and the retention periods are adequate.
- Whether the Terms, Disclaimer and Review Policy, which are not yet written, are required.

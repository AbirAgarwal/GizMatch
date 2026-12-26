# Catalogue administration

This document covers how the administrator writes catalogue data, and what the database role allows.

## Database role

Migration `20261228000000_catalogue_admin.sql` creates the role `gizmatch_admin`. The web application must connect as a login that is a **member** of this role, and must run its catalogue writes under it. Granting membership is an operator step, because the migration does not know the login name. Run it in the Supabase SQL editor after reviewing the migration, replacing `app_login` with the actual login:

```sql
grant gizmatch_admin to app_login;
```

Do not run this against production until the migration itself has been reviewed and approved.

## What the role can and cannot do

| Area | Allowed | Refused |
| --- | --- | --- |
| Products | create, edit descriptive fields and publication status | delete |
| Variants | add, edit configuration, retire | delete, verify |
| Retailer links | add, edit, remove, for one exact variant | `checked` status set by hand |
| Prices | append a verified price with a source | edit or delete a price, estimates, samples, unverified figures |
| Sources, retailers | add sources, add or edit retailers | delete retailers |
| Feedback, analytics, sessions, audit log | none | read, write, delete |

Verified variants and prices are protected by database triggers from migration `20261223000000`. The role's row-level security policies add a second check.

## Rules the server applies first

- A product can only be published if its launch date is on or after 2022-01-01.
- Smartphones, laptops and tablets must state RAM and storage for each variant.
- Retailer links must be `https://`, with no username or password, and with no affiliate or referral parameters.
- A price needs an amount, an observed date that is not in the future, and a named https source with a title. It can only name a retailer that already has a link for that exact variant.

## Testing

`tests/db/catalogue-admin.test.ts` runs every operation against the in-memory database as `gizmatch_admin`, after loading the real catalogue. It asserts both the successful writes and the refusals. Run it with `npx vitest run tests/db/catalogue-admin.test.ts`.

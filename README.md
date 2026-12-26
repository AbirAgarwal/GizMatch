# GizMatch

**Find Your Perfect Match.** GizMatch is an electronics discovery, comparison and personalised recommendation platform for Indian consumers.

GizMatch is a product of **TantraYantra**. Powered by TantraYantra.

> GizMatch is a TantraYantra product that helps consumers discover, compare and find the perfect electronics based on their needs and budget.

## What it does

- Browse seven categories: smartphones, laptops, tablets, smartwatches, earbuds and headphones, gaming consoles, computer accessories.
- Search by product name, brand, model number, category and specification, with autocomplete, typo tolerance, no-results state and search history.
- Filter by budget, brand, availability, verified rating and category-specific specs. Filters combine, show active chips, offer clear-all and a mobile drawer.
- Sort by popularity, price (low/high), newest, or highest verified rating.
- **Find Your Perfect Match**: a per-category questionnaire with conditional questions, back/change/skip/progress/restart, and a client-side weighted recommendation engine that returns the best three products with match %, reasons, strengths, weaknesses and specs.
- Product detail pages with specs, features, pros/cons, variants, retailer listings, similar products, compare and wishlist buttons.
- Compare two or three products across a category (or basic fields across categories), with differences and best-value markers.
- Wishlist and comparison selections stored in the browser's LocalStorage.
- Location selector (major Indian cities and PIN code), stored in LocalStorage. It does not change prices, because the dataset has no city-specific prices.
- Light and dark themes, responsive layouts, About page with TantraYantra attribution, sitemap, robots.txt, metadata and Open Graph tags.

## Constraints this project follows

- **One Vercel project.** GizMatch is a full-stack Next.js 15 application: the public catalogue is prerendered from static JSON, and the feedback, analytics and administrator routes run as server functions on Vercel.
- **Zero-cost stack.** Supabase Postgres (free tier), Vercel (free tier), no paid APIs or services.
- Feedback and analytics are privacy-limited. See [Privacy Policy](src/app/privacy/page.tsx) and [Privacy operations](docs/PRIVACY_OPERATIONS.md).
- Brand logos and app icons are the exact approved crops from the supplied concept board, unmodified.

## Getting started

Requirements: Node.js 20.9+ and npm.

```powershell
npm install
npm run dev          # local development at http://localhost:3000
npm test             # unit tests for data integrity, search, filters and recommendations
npm run typecheck    # TypeScript check
npm run build        # production build (prerendered pages and server routes)
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): structure, modules, state, recommendation engine.
- [Admin, feedback and analytics](docs/ADMIN_AND_FEEDBACK.md): administrator sign-in, feedback, analytics, environment variables, production setup.
- [Privacy operations](docs/PRIVACY_OPERATIONS.md): what personal data is held, deletion requests, retention.
- [Search Console setup](docs/SEARCH_CONSOLE_SETUP.md): verification, sitemap and robots checks that need your Google account.
- [Product data sources](docs/PRODUCT_DATA_SOURCES.md): launch scope, field meanings, what is published, known gaps.
- [Image attribution](docs/IMAGE_ATTRIBUTION.md): licence rules and the attribution record. No images are in the repository yet.
- [Environment variables](.env.example): every variable name, with its scope.
- [Product data](docs/PRODUCT_DATA.md): dataset schema, identifiers, sourcing, verification status, how to add products.
- [Deployment](docs/DEPLOYMENT.md): GitHub and Vercel setup, preview deployments, production.
- [Status and limitations](docs/STATUS.md): what was verified, what is not, known issues.

## Licence and attribution

Brand assets are the property of their owners and are included as supplied for this product. Product names and trademarks belong to their respective brands. Product photos are not included yet; the site shows labelled placeholders.

# Deployment

GizMatch is one Next.js 15 application deployed as one Vercel project. Vercel runs `npm run build`, serves the prerendered pages, and runs the feedback, analytics and `/admin` routes as server functions. Production setup steps for the database, migration and administrator authenticators are in [Admin, feedback and analytics](ADMIN_AND_FEEDBACK.md).

## Build settings (Vercel project)

| Setting | Value |
|---|---|
| Framework preset | Next.js (auto-detected) |
| Install command | `npm install` (default) |
| Build command | `npm run build` |
| Output | Next.js default build (`.next/`). There is no static export. |
| Node.js version | 20.9 or later (Vercel default is fine) |
| Production branch | `main` |

## Environment variables

None are required. The optional `NEXT_PUBLIC_SITE_URL` sets the canonical base URL used in the sitemap, robots.txt and Open Graph tags. If unset, the default is `https://gizmatch.vercel.app`. Set it to the production URL once it is known.

No secrets are needed or stored in the repository.

## Git-connected deployment

1. Push the repository to GitHub (`main` is the production branch).
2. In Vercel, import the GitHub repository as a new project.
3. Accept the build settings above and deploy.
4. Every push to `main` creates a production deployment.
5. Every push to another branch or pull request creates a preview deployment with its own URL.

## Verifying a deployment

After each deployment:

- Open the production URL and check `/`, `/smartphones`, `/product/samsung-galaxy-s25`, `/find/smartphones`, `/search?q=iPhone%2016`, `/compare`, `/about`.
- Check `/sitemap.xml` and `/robots.txt`.
- Check the browser console for errors.

## Local production check

```powershell
npm run build
npx --yes serve out
```

`serve` handles clean URLs. The build also prints the list of prerendered routes.

## Future backend

The catalogue pages still come from the build-time snapshot. The server routes use `DATABASE_URL` at run time. Never prefix a server variable with `NEXT_PUBLIC_`.

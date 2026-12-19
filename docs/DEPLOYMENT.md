# Deployment

GizMatch is a static site. Vercel builds it with `npm run build` and serves the `out/` directory.

## Build settings (Vercel project)

| Setting | Value |
|---|---|
| Framework preset | Next.js (auto-detected) |
| Install command | `npm install` (default) |
| Build command | `npm run build` |
| Output | Next.js static export, `out/` (set by `output: "export"` in `next.config.ts`) |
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

The app avoids server APIs so it can stay on static hosting. A future backend should replace the data loaders in `src/lib/data.ts` and the retailer listing builder, not the UI components.

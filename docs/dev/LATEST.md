# Current development direction

CI mode: `DEPLOY_ONLY`.

Static Astro site with Tailwind CSS and TypeScript. GitHub Actions deploy.yml builds on main using Node 22, npm ci and npm run build; GitHub Pages serves dist. Existing README documents DEPLOY_ONLY and the build/astro check. No new CI provider or ruleset.

Local validation: `npm ci`, `npm run build`, `npm run check:reader`, and `npx astro check` when validating TypeScript. The first three commands validate installed dependencies, static output and the reader contract. Hosted deployment and real browser evidence are separate. Keep all paid features and new service dependencies opt-in.

Feature goals and current/better design: [Feature Design](../design/features/README.md). This is part of Design, not a separate governance owner.

## Recurring engineering and performance review

Every **30 calendar days**, review current reliability, duplicated work, loading and interaction performance, media transfer, and build/maintenance costs; every **90 days**, deepen the review with representative user journeys and comparable measurements. Investigate confirmed regressions promptly. Implement only evidence-backed improvements; preserve content accuracy, accessibility, privacy, existing tests and release gates. Record measured results (or a justified no-change outcome) and next review date separately from delivered changes. Do not force code changes, new dependencies, hosted builds or deployments merely to satisfy the cadence.

# Kinora

Workout tracker app.

React + TypeScript + Tailwind CSS v4, built with Vite and `vite-plugin-pwa` (offline, installable). Backend on [Convex](https://convex.dev), hosting on [Netlify](https://netlify.com). Texts live in `src/i18n` (i18next, Polish and English).

## Scripts

```sh
pnpm install
pnpm dev         # dev server + `convex dev` (syncs convex/ to the dev deployment)
pnpm dev:app     # dev server only
pnpm test        # Vitest + Testing Library + convex-test
pnpm build       # type-check, build, generate the service worker
pnpm preview     # serve the production build
```

On a new checkout, run `pnpm exec convex dev` once: it asks for the Convex project and writes `.env.local`.

## Deploys

A production build on Netlify deploys `convex/` first, then builds the app against it (`netlify.toml`). The `CONVEX_DEPLOY_KEY` in Netlify's environment variables decides which deployment that is:

- **Production** (a push to `main`): the Convex production deployment.
- **Deploy previews** (a pull request into `main`): the Convex development deployment. All previews and `pnpm dev` share it, so the last one to push replaces the others' functions and schema.

## Claude Code

`.claude/settings.json` enables the Convex and Netlify plugins for this repo, which bring both MCP servers and their skills.

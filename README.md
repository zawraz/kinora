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

## Languages

Polish and English, chosen at `/settings` (in the menu under your name in the header, or the settings button when signed out). The choice is kept on the device; before one is made, the app follows the device's language. To add a language, copy `src/i18n/en.ts`, then add it in `src/i18n/index.ts` and `src/screens/Settings.tsx`: the type check reports any missing text.

## Branches

- `dev` is the default branch. Every pull request goes into it; merging there does not deploy to production.
- `main` is what is live. Only `dev` is merged into it, with a pull request, and that merge is the production deploy. Use a merge commit, not a squash, so the two branches keep the same history.

## Deploys

A production build on Netlify deploys `convex/` first, then builds the app against it (`netlify.toml`). The `CONVEX_DEPLOY_KEY` in Netlify's environment variables decides which deployment that is:

- **Production** (a push to `main`): the Convex production deployment.
- **Deploy previews** (a pull request into `main`): the Convex development deployment. All previews and `pnpm dev` share it, so the last one to push replaces the others' functions and schema.

## Sign-in

People sign in with Google through [Convex Auth](https://docs.convex.dev/auth/convex-auth), then choose once whether they are a coach or a client. Each Convex deployment needs its own environment variables (`pnpm exec convex env set NAME value`, with `--prod` for production); a deploy fails without the first two:

| Variable | Development | Production |
| --- | --- | --- |
| `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` | the Google OAuth client | the Google OAuth client |
| `SITE_URL` | not set: `http://localhost:5173` | `https://getkinora.netlify.app` |
| `PREVIEW_SITE` | `getkinora`: lets people sign in on its deploy previews and on `https://dev--getkinora.netlify.app` | not set |
| `ADMIN_EMAILS` | Google addresses of the admins, separated by commas | the same |

The Google OAuth client must allow the redirect address `<CONVEX_SITE_URL>/oauth/google/callback` of each deployment.

Admins can switch between the coach's and the client's app at any time; everyone else keeps the role they chose. The list is checked at sign-in, so after changing it, sign out and in again.

## Invitations

A coach's **invitation** is a link (`/join/<code>`) shown as text and as a QR code at `/invite`. One works for any number of clients. Changing the link makes the old one, and its QR code, stop working. Whoever opens it signs in and accepts, which makes them a client of that coach; a client has one coach at a time.

- `convex/invitations.ts` has the functions, `convex/model/invitations.ts` the rules for who can accept. Admins can accept their own invitation, to try both sides with one account.
- `coachings` says who trains with whom. Ended ones are kept as history.
- Links point at the site they were made on: on a preview they open that preview, and on `localhost` a phone can't open them.

## Training

A coach opens a client from their list, at `/clients/<id>`: the week on a body map, and the client's trainings with the progress in every exercise. They change the plan and enter results there.

A client sees the same trainings on their start screen, without the buttons that change the plan. Starting one opens it card by card, at `/trainings/<id>`: every set is saved as soon as it is entered, so a training can be left and picked up again the same day.

Only the client and their current coach can see any of it. `trainingClient` in `convex/model/trainings.ts` is the one place that decides, and `MAY` next to it says who may do what:

| | Coach | Client |
| --- | --- | --- |
| Change workouts and exercises | yes | no |
| Enter, change and delete results | yes | yes |
| Comment on an exercise or a training | replies only | yes |

Everyone changes and deletes only their own `comments`. Deleting a comment deletes its replies too.

- `trainings` (A, B, C…) have `exercises`, which have `results`: the sets done on one day. Removed trainings and exercises stay in the database, because results point at them; a deleted result is gone.
- The body map counts the sets done from Monday to Sunday. Exercises without body parts don't count towards it.
- The graphs show the heaviest set of each result, or the most reps or seconds when there is no weight. The newest 52 results are shown.

### Exercise library

Coaches pick exercises from a library of about 900, or type their own. It comes from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in the public domain. Its names and instructions stay in English; the muscle groups and filters have names in every language of the app.

Fill it once on each deployment. Running it again only writes what changed:

```sh
pnpm exec convex run library:importAll
pnpm exec convex run library:importAll --prod
```

- `SOURCE` in `convex/model/library.ts` pins one version of the dataset. For a newer one, change it and run the import again. Exercises the dataset has dropped stay.
- Pictures are links to the dataset's files on GitHub; none are stored.
- `BODY_PARTS` in `convex/model/bodyParts.ts` has exactly the dataset's muscles. Older exercises may still say "back" or "obliques": they are shown as lats and middle back, and as abdominals.
- A training gets its own copy of the name and the muscles, which the coach can change, and a link to the library for how to do the exercise.

### Made-up client

To try it with a made-up client on the development deployment:

```sh
pnpm exec convex run samples:addClient '{"coachId":"<your id in users>","today":"2026-01-31"}'
pnpm exec convex run samples:removeClients '{"coachId":"<your id in users>"}'
```

## Billing plans

What people pay for, as opposed to the training plans coaches write. Everyone is on the free, unlimited plan for now.

- `convex/model/billingPlans.ts` lists the plans: who can have them, the price (free, one-time or subscription), and the limits. Add new ones there.
- `billing.current` returns the signed-in user's plan. `hasRoomFor` checks a limit.
- `billing.grant` and `billing.endGrant` move a user to another plan and back. They are internal, meant for a payment provider's webhook.

## Claude Code

`.claude/settings.json` enables the Convex and Netlify plugins for this repo, which bring both MCP servers and their skills.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

## Schema changes

People's data is already in production, so a change to `convex/schema.ts`, or to a validator it uses, must fit the rows that exist.

1. **Only add or widen**: a new table, a new `v.optional(...)` field, or more allowed values. Anything else, such as a required field, a removed or renamed one, fewer allowed values or a new meaning for the same field, needs a migration. Follow the `convex:migrate` skill: widen, fill in the old rows, check them, and only then tighten, in a later release. Install `@convex-dev/migrations` when the first one is needed.
2. **Say what happens to existing rows** in the pull request, and add a test with a row in the old shape. Convex refuses a schema that rows don't fit, but it doesn't notice a field that now means something else.
3. **Before `dev` goes to `main`**, compare the two schemas, including the validators in `convex/model/`. List every migration, when it has to run, and whether the previous version could still be deployed once new data is saved.

## Versions

The app shows its version at the bottom of Settings. Versions are `0.MINOR.PATCH` and count releases to production (`dev` into `main`), not merges into `dev`.

- **Minor** goes up, and patch back to 0, when a release has anything new or changed that people can see.
- **Patch** goes up when it has only fixes, or nothing visible.
- `0` stays while the app is an MVP. Only the user decides when it becomes `1.0.0`.

The number is only in `package.json`, and changes only when the user asks for a release:

1. Look at what is in `dev` and not in `main`, choose the next number, and tell the user which one and why.
2. Change it in `package.json` with a pull request into `dev`, then merge `dev` into `main`.
3. Tag the merge commit on `main`, such as `v0.3.0`, and make a GitHub release from the tag that lists what changed for people, in plain words.

## From ticket to app

Every change people can see goes ticket → design → approval → app. The [design canvas](https://claude.ai/artifact/FVkzdDKX3tBuZQfSPkFmGW) is the source of truth for how it looks and works. Tickets and their status on the board follow the `github-issue` skill.

The name of a canvas page says what its screens are:

| Page | Shows | Build from it? |
| --- | --- | --- |
| `App: …` | The app exactly as it is now | No, it is the starting point |
| `Next: #N …` | A proposal | No, ask for approval first |
| `Approved: #N …` | A design the user approved | Yes |

1. **Ticket.** Settle its open questions with the user first. Answering them does not approve the design.
2. **Design.** Draw it on the feature's own `Next: #N …` page, never on an `App` page, however small the change. Note next to the screens what changes from today. Give the ticket a `## Design` section, before "Done when", that links to the page and to each screen, desktop and phone, and says it is a proposal. Status: "Awaits design approval".
3. **Approval.** Only the user approves, by ticket. Rename the page to `Approved: #N …`, and write the new name and "Approved on DATE" in the ticket. Status: "Ready for agent". A page shared by several tickets is renamed once all of them are approved; until then each ticket says whether it is. A later change the user didn't ask for needs approval again.
4. **App.** Build from the approved page, for phone and desktop. The app must match it exactly: before opening the pull request, put every approved screen next to the same screen of the running app, desktop and phone, and fix what differs. If something has to differ, change the design and ask first.
5. **Merge.** Open a pull request into `dev`. Once its checks are green and the screens match, merge it with a merge commit, without asking again. Don't merge while a question or a difference from the design is open. `main` is never part of this: only when the user asks for it.
6. **Canvas.** Right after the merge, as part of the same work, capture the screens again from the merged app and update every `App` screen that changed, not only the ones that were designed. Check each capture against the app, delete the feature's page and point the ticket's links to the `App` screens.

A ticket is finished only after step 6: the canvas's `App` pages then show exactly what is in `dev`. Say in the report that it was done, or what is left.

On the canvas:

- One row is one screen: desktop on the left, phone on the right. General screens come first, detailed ones below.
- Screens are made from the app's real components, never drawn by hand, with made-up names and data.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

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
4. **App.** Build from the approved page, for phone and desktop. If something has to differ from it, change the design and ask first.
5. **Canvas.** Once the pull request is merged into `dev`, capture the finished screens from the app onto the `App` pages, delete the feature's page and point the ticket's links to the `App` screens.

On the canvas:

- One row is one screen: desktop on the left, phone on the right. General screens come first, detailed ones below.
- Screens are made from the app's real components, never drawn by hand, with made-up names and data.

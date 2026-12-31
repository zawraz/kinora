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

The version at the bottom of Settings is the one in `package.json`, and changes only with a release (see `CLAUDE.md`). Outside production it has the commit in brackets.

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

### Deleting an account

Everyone signed in can delete their account in the settings, on a second press (`accounts.remove`). It can't be undone.

| | A client deletes | Their coach deletes |
| --- | --- | --- |
| Plans, results, reports, remarks, goals, measurements, tests, recordings with their files | all deleted, whoever wrote them | the client keeps them, with "Former coach" as the name |
| Plans being prepared, and private visits | deleted | deleted |
| The coach's templates, own exercises and tests, notebook and invitation | stay | deleted |
| The coaching | deleted | deleted; the client can join another coach |

- At once, in one transaction, the person is gone for everyone: their user, sessions, link to the Google account, coachings and invitation. Signing in again with the same Google account makes a new, empty user.
- Their other rows go right after that, in steps of `ROWS_AT_ONCE` (`convex/model/deletions.ts`). `deletions` says whose are still to go, and a job in `convex/crons.ts` goes on with one that stopped. It logs an error with the id for one that isn't done after a day.
- The person's other devices forget their videos, drafts and timers when `accounts.deletedHere` tells them, which only the sessions they had can ask, and only while their token is valid: about a minute. One that is asleep then is only signed out.
- An admin may have been both, so both sides are always gone through.
- An own exercise that is in a client's plan leaves its muscles behind, for as long as it is in one; its name, coach and everything else go. Only the client's history of plan changes still has the name ("Added exercise: …"). "For next time" of public visits goes too.
- What stays points at a user who isn't there. Use `authorOf` in `convex/model/users.ts` for a name, and `authorName` in `src/lib/names.ts` to show it.
- **A new table needs a decision** in `DECISIONS` in `convex/accounts.test.ts`, which fails without one, and its place in `convex/model/deletions.ts`.

## Invitations

A coach's **invitation** is a link (`/join/<code>`) shown as text and as a QR code at `/invite`. One works for any number of clients. Changing the link makes the old one, and its QR code, stop working. Whoever opens it signs in and accepts, which makes them a client of that coach; a client has one coach at a time.

- `convex/invitations.ts` has the functions, `convex/model/invitations.ts` the rules for who can accept. Admins can accept their own invitation, to try both sides with one account.
- `coachings` says who trains with whom. Ended ones are kept as history, until either of the two deletes their account.
- Links point at the site they were made on: on a preview they open that preview, and on `localhost` a phone can't open them.

## Training

Coaches have two places, **Clients** and **Plans**, and move around with a pane beside the page, which folds to icons, or a footer on a phone (`src/components/CoachNav.tsx`). `.app-frame` in `src/index.css` leaves room for it. While a client is open, their three parts are in it too; on a phone they replace the usual items. Inviting clients is in the menu under the coach's name.

The cards on the home screen are in groups (`src/screens/ClientCards.tsx`): clients with nothing to train, those with a round to review, those who wrote, and below a line everyone else. Within a group they keep the coach's own order. A card's button is for what brought it to the top. On a phone the cards are folded at first.

Answers in the weekly report that need a look are marked on the cards: those that got worse than the week before, and those that are the worst there is, except for hours of sleep and water, where only a change counts (`problemsOf` in `convex/model/reports.ts`).

A coach opens a client from their list at the plan. The client has three parts:

- **Plan**, at `/clients/<id>/plan`: the client's trainings with the progress in every exercise, and the week on a body map. The coach changes the plan and enters results there. A round that waits for a review is counted on it, and the button beside the name opens the review.
- **Progress**, in tabs: weight and sizes at `/clients/<id>/measurements`, the body map at `/clients/<id>/body`, the tests at `/clients/<id>/tests` and the goals at `/clients/<id>/goals`.
- **Contact**, in tabs: everything the client wrote at `/clients/<id>/remarks`, the weekly reports at `/clients/<id>/report` and the visits at `/clients/<id>/visits`.

A client has the same three: **Training** is their start screen, **Progress** starts at `/measurements` and **Contact** at `/remarks`. They are in the header, or in a footer on a phone (`src/components/ClientNav.tsx`), which is gone while something is filled in.

Another page of Progress or Contact goes into `AREA_PAGES` in `src/lib/area.ts`, `CLIENT_PAGES` in `src/lib/path.ts` and `src/App.tsx`. The tabs and the navigation then work by themselves.

A client sees the same trainings on their start screen, without the buttons that change the plan. Starting one opens it card by card, at `/trainings/<id>`: every set is saved as soon as it is entered, so a training can be left and picked up again the same day.

**Endurance** is a training of its own, or a section at the end of a strength training. The coach plans its parts at `/clients/<id>/endurance`, and in a prepared plan at `/plans/<id>/endurance`. The client marks it as done with one tap, with the distance, time and pulse if they like, or goes part by part with a **live timer**, at `/trainings/<id>/timer`. How it went is at `/trainings/<id>/done` for the client, who can correct it, and after the coach's address for the coach.

The timer (`src/lib/enduranceTimer.ts`) keeps only the moments when something happened, on the device, for each user and training. So it is right after any time in the background, it goes on without a connection while the app is open, though opening the app again needs one, and it isn't on another device. Everything is sent at the end, and stays on the device until it is saved.

A client can send their coach **recordings** of an exercise: videos of any length, up to 50 MB each, with a question. The camera button on the exercise's card opens them, with the coach's answers; so does "Recordings" in the exercise's details. The upload goes on when that is closed (`src/lib/uploads.ts`), and a button in the header leads back to it. The app doesn't reload to a newer version until it is done, nor while anything else is unsaved: `src/lib/reload.ts` waits for a quiet moment, and a form that isn't in a sheet says with `useUnsaved` that it has something to lose. What is kept after leaving a form (`draftsBy`) counts too, until it is saved or nobody can get back to it any more (`src/lib/useDraftsEnd.ts`). Each recording is deleted 30 days after it was sent. Both sides see that date. The coach plays and answers them in the exercise's details, where the client's card and the exercise in the plan lead while there are new ones, at `/clients/<id>/plan/<exercise>`.

Clients also fill in a **weekly report**, at `/report`: how they felt, recovered, slept and ate. A week goes from Monday to Sunday, and its report is open from that Sunday to the end of Wednesday, where the client is. The report of the week and the earlier ones are at `/report/earlier`, and a number on Contact says when one is due.

Everything a client writes to their coach, about an exercise, a training or nothing in particular, is a **remark**, called a message in the app. The client has them all at `/remarks`, where they can write a new one. A remark is current until the client or the coach marks it as settled; a reply doesn't settle it.

A client's **goals** are what matters now, in the coach's words. The coach keeps them; the client reads them at `/goals`. One that is reached is ticked off and kept with its date, and one that no longer matters is deleted.

A coach also has **notes** on a screen of their own, `/notes`: things to do, about nobody in particular. One can have a deadline, a day with or without an hour; without one it is noon. Those due soonest are first, and the navigation counts the ones that are due. Items are ticked off, which moves them to the bottom, and the ticked ones are cleared together, for good. Only the coach who wrote them ever gets them (`convex/notebook.ts`, table `notebookItems`).

A **visit** is what a coach did with a client at one consultation or massage: its day, its kind, what was done and, for themselves, what to do next time. It is private until the coach makes it public. The client has the last public one on their start screen and all of them at `/visits`, to read.

The **body map** has a page of its own, for the client at `/body`: tapping a part shows its sets this week, last week or in the whole cycle, and the exercises they are of. The switch above it shows **points** instead, at `/points` after the same address: places on the front or the back of the body, each with a note, such as where something hurts. The client and the coach both add, change, close and delete them, also each other's. One that is no longer current leaves the map and stays in the list of earlier points, from which it can be marked again or deleted. Two more views are pictures that count nothing: **layers**, at `/layers`, name the muscles on the surface and under it and say what each one does, and **planes**, at `/planes`, show chains of muscles that work together in one plane of movement. Their shapes, places and lists are in `src/lib/muscles.ts` and `src/lib/chains.ts`.

**Body weight** is on the page "Weight and sizes", for the client at `/measurements`: a graph for a month, three months, a year or everything, and the entries under a form. There is one entry a day; saving for a day that has one replaces it, and the form says so first. The client and the coach both enter, change and delete it, also each other's, and the coach's entries are marked as theirs. The line of the graph never breaks: a day without an entry has no dot, and the line goes straight on to the next one.

**Sizes** are on the same page, at `/sizes` after its address: chest, shoulders, arm, waist, hips, thigh and calf, in centimetres. They are entered at `/measure`, on a deck of cards like the weekly report's, one for each and a last one to check them all. What is skipped is missing from that day: no old value is kept or repeated, there is no dot for it, and its card opens empty when it is come back to. There is one entry a day, and saving for a day that has one replaces the whole entry. One graph has them all laid over each other: every line shows the change since that measurement's own first value, so all begin at one point. One first measured later goes level from there to its first dot, and the list says which day that was. The entries work as those of the weight do.

**Tests** are on a page of their own, for the client at `/tests` and for the coach at `/clients/<id>/tests`: the talk test, 30 minutes at threshold and 5 minutes MAS. Each has its instructions, its latest result with how it compares to the one before, and its earlier results: a graph of the number that decides whether it got better, higher when it is, and a list to correct them in. The client and the coach both enter, change and delete them. In endurance trainings the latest test of each level says the pace to expect, and where an empty pulse ruler rests before there is a last time; nothing is written into the plan, and a pulse range the coach typed in stays. The coach's form says what the test measured, and links to the tests. The two tests with a set time can be done with the live timer, at `/<test>/timer` after the page's address: it is the one of endurance trainings with one part, kept on the device for each client and test until its result is saved. On a phone each test folds under its name and latest result, with at most one open.

A coach can also **make tests of their own**, at `/clients/<id>/tests/new`: a name, how to do it, what it measures, ticked from a fixed list, and when it got better. They add one to a client on the client's page of tests, where they can adjust it for them first, and later with the pencil on its card. The client sees it from then on, and its results work like those of the built-in tests. The pencil beside each of their own tests opens it at `/clients/<id>/tests/own/<test>`, to change or delete it; copies that clients have stay as they are. A test can be taken off a client too: without results it is deleted, and with results it is hidden, with them, until the coach adds it again from "Taken off earlier".

The last built-in test is **max lifts**: the most a client can lift for one clean rep. The coach chooses its exercises for each client, from the library, their own ones or the client's plan, and only then the client sees it. The maxes are entered one by one at `/max` after the page's address, an exercise on each card, and an exercise can be skipped. The card shows the latest max of each exercise and how many got better; the earlier results have a graph for each exercise, also for one that has been taken off the list.

Only the client and their current coach can see any of it, and private visits only the coach who wrote them. `trainingClient` in `convex/model/trainings.ts` is the one place that decides, and `MAY` next to it says who may do what. A change to a training, exercise, result or comment of someone else is refused like one to something that doesn't exist (`convex/strangers.test.ts`):

| | Coach | Client |
| --- | --- | --- |
| Change workouts and exercises | yes | no |
| Enter, change and delete results, and rate how hard each set was | yes | yes |
| Choose the scale for effort, RIR or RPE | yes | no |
| Complete or skip a training | no | yes |
| Write remarks, also about an exercise or a training | replies only | yes |
| Mark a remark as settled | yes | yes |
| Fill in the weekly report | no | yes |
| Add, change, tick off and delete goals | yes | no |
| Add, change, publish and delete visits | only their own | no |
| Add, change, close and delete points on the body map | yes | yes |
| Enter, change and delete the body weight and sizes | yes | yes |
| Make, change and delete tests of their own, add them to a client, adjust them there and take them off | yes | no |
| Choose the exercises for max lifts, and how to do them | yes | no |
| Enter, change and delete test results, max lifts included | yes | yes |
| Send and delete recordings of an exercise | no | yes, to send one they need a coach |
| Answer a recording | yes, once each | no |

Everyone changes and deletes only their own `comments`. Deleting a comment deletes its replies too. What is about a training or an exercise can be answered and changed only while that is in the plan; it can always be settled.

- `reports` has one report per client and week. `openWeek` in `convex/model/reports.ts` says which week can be filled in, and the server checks it with its own clock and the client's distance from UTC. What got worse or better since the week before is worked out for the coach and never shown to the client. A client's card shows two answers of their newest report, chosen by `cardAnswers`, the worse ones first; a report whose week began more than two weeks before this one is left out.
- `goals` are the client's, so a new coach goes on with all of them. A reached one has `reachedAt`, which sorts them, and `reachedOn`, the day where the coach was. Only `MAX_GOALS` can be current at once.
- `visits` belong to the coach who wrote them, unlike goals: a new coach doesn't see an earlier one's, and a former coach can't open or change theirs. The client keeps every public one. What is private never reaches the client's device, not even that it is there: they have queries of their own (`mine` and `myLast` in `convex/visits.ts`), which read only public visits, by an index, and leave out `next`. Changing a visit of someone else is refused like one that doesn't exist, and deleting it does nothing. The same goes for the goals of someone else's client.
- `bodyPoints` are the client's, so a new coach goes on with all of them and a former one sees none. A point keeps its side of the body and its place in the units of the figure (`convex/model/bodyFigure.ts`, which the map is drawn from too), and who added it. What the place is called is worked out from it by `spotOf` in `convex/model/bodyPlaces.ts`; right and left are the client's own. An earlier one has `closedAt`. A change is sent with the point as the person saw it, and refused when what it changes has changed since. Only `MAX_POINTS` can be current at once.
- `weights` are the client's too, on the same terms. A weight is kept in whole tenths of a kilogram, with the day it is for and who entered it. Changing an entry leaves its author, and replacing one from the form makes it the saver's. Both send the entry as the person saw it, and one that has changed since is refused, so nothing is overwritten unseen. `convex/model/measurements.ts` has what isn't about weight alone: the tenths, who entered something and who may change it.
- `sizes` work like `weights`, in whole tenths of a centimetre. An entry has only what was measured, and at least one size; `convex/model/sizes.ts` has the limits, for the forms and the server. The graph gets every entry, or the newest `MAX_SIZES_ON_GRAPH` with the first value of each measurement when there are more, and then it says so.
- `testResults` work like `weights`: one a day for each test, sent with what the person saw. What a test measures is data (`TestShape` in `convex/model/tests.ts`): the numbers, the one that says whether it got better, the set time for the timer, and what is worked out. A result has only what was entered, in whole base units, such as metres or tenths of a kilometre an hour; pace and speed that can be worked out are never stored. The three built-in tests are in `BUILT_IN` there, and their names and instructions in the texts of the app.
- `ownTests` are the tests a coach made; only they see them. Adding one to a client makes a copy in `clientTests`, which is the client's: it stays with its results when the coach changes, and the new coach goes on with it. The copy says nothing of the test it was made from, so neither follows the other. One that was taken off with results has `takenOffAt`: every query and mutation of results treats it as if it wasn't there. `convex/model/ownTests.ts` has what both can be made of and how many there can be. A result keeps every number it was entered with: one that is no longer measured is still shown in it and can be corrected, but isn't asked for in a new result.
- `maxTests` has the exercises for a client's max lifts, one row for each client, and `maxResults` what they lifted, one entry a day like the `sizes`. Both name the exercise of the library or the coach's own (`libraryId` and `ownId` of a plan's exercises), never a row of a plan, so results go on from plan to plan; one typed in for a single training can't be chosen. A skipped exercise is missing from the entry, and an exercise taken off the list stays in the entries it is in. `convex/model/maxes.ts` has the rules.
- `recordings` belong to an exercise and, like results, are shown at every copy of it (`lineId`). `convex/model/recordings.ts` has the rules. The browser gets an upload address from `start`, sends the file to Convex's storage and calls `attach`, which checks everything again: the exercise, the places left, and the size and type of the stored file. It deletes a file it refuses, and never touches one that is in a recording. A file can be `MAX_RECORDING_SIZE` at most (50 MB); its length isn't limited. A recording is new to the coach until one plays it (`watchedAt`).
- A recording is deleted with its file 30 days after it was sent, also when its exercise has left the plan. It also goes with the client's account. Two jobs in `convex/crons.ts` do the cleaning: one deletes those recordings, every hour, and the other the files that never became one, such as those of cancelled uploads. **Before another table gets files, add it to `isFileUsed`**, or that job deletes them; a test reminds of it.
- All recordings together can take `MAX_ALL_RECORDINGS_SIZE` (800 MB) of the 1 GB that the free Convex plan stores; the rest is for files on their way. A new one can't be started with less than the largest file left, and `attach` checks the real size again. `recordingsSize` has one row with the bytes they take, changed only with the recordings (`addRecording`, `deleteRecording`). After changing recordings by hand in the dashboard, delete that row: the next recording added or deleted counts them all again.
- `trainings` (A, B, C…) have `exercises`, which have `results`: the sets done on one day. Removed trainings and exercises stay in the database, because results point at them; a deleted result is gone.
- A training with `kind: 'endurance'` has `parts` instead of exercises; a strength training with `parts` has an endurance section after its exercises. `convex/model/endurance.ts` has the rules: a part is a steady effort or intervals, at one of three levels, and everything is in whole seconds, metres and heartbeats a minute. The pace is always worked out, never stored.
- `enduranceResults` has what a client did of it, one row for a training, a step and a day, with the parts as they were planned then. It has only totals, or with the live timer every part too. It is saved whatever the coach has changed or removed meanwhile (`save` in `convex/endurance.ts`), and can be corrected but not deleted. In a copy for the same client a training keeps a link to the one it comes from (`lineId`), so that "last time" goes on.
- `programs` says how a client's trainings are spread over time (`convex/model/cycles.ts`). In a simple cycle every training once is a round, repeated a number of times.
- `completions` has which trainings the client completed or skipped in each round. Only they decide that, whatever they left out; results alone don't complete anything. Once every training is decided, the round goes to `finishedSteps` and the next one starts. After the last one nothing repeats by itself.
- A plan has a `state`: `template` (a coach's own, at `/plans`), `draft` (being prepared for a client, who doesn't see it), `next` (starts after the current one), `active` or `ended`. `prepare` makes a draft as a copy and `confirm` gives it to the client, so every new plan can be adjusted first at `/plans/<id>`.
- A copy can come from a template, from the client's own earlier plans or from the plan of any of the coach's current clients. Results and comments are never copied.
- "Add new client" makes a template too. The invitation link is the same for everyone, so nothing tells who a plan is meant for: the coach gives it by hand once the person has joined.
- Trainings get their `clientId` only when the plan becomes active. Until then only the coach who prepares it can reach them (`requirePrepared`).
- In a copy for the same client, exercises keep a link to the ones they come from (`lineId`), so the graphs go on from one plan to the next.
- A `periodized` cycle has mesocycles made of microcycles (weeks). Each week is a step with trainings of its own (`trainings.microcycle`), which the coach can copy from the week before. A week keeps its key when others are added or removed, and nothing can change before what the client has begun. The default template is a suggestion for coaches to change, and the app doesn't claim it works better than the simple one.
- A client's comment is new to the coach (`newFrom`) until they reply, mark it as read or either of them settles it. It is settled only with `settledAt`, so all comments from before there were remarks are current. A general one has the client's id instead of a training's. `convex/model/comments.ts` has these rules. `coachings.board` has what the client cards show: the number of new and of current remarks, each read only up to one past `MAX_CARD_REMARKS`, as it reads every client at once, and shown with a plus above that limit, and the start of the newest new one.
- A coach reviews each finished round at `/clients/<id>/review`, or how things are going without one. `reviews` has their remarks. `planChanges` notes what they change in a plan the client has begun, and the next review tells the client. The client goes on without waiting.
- `/reviews`, where the coach went through all of them, now leads to the clients.
- A review shows progress over this week, this cycle (since the plan's `startedOn`), the whole program (this plan and the ones it `continues`) or everything ever. It puts exercises of the same name together, whichever plan they were in.
- Plans from before `programs` have no row there. They are read as one round, and get their row with the first change (`ensureProgram`).
- The body map counts the sets done from Monday to Sunday, and on its own page also in the whole plan followed now: everything entered in that plan, whatever day it is for. Exercises without body parts don't count towards it. `convex/model/bodySets.ts` has the rule, the same for every map. A cycle with more results than one query can read gets no numbers at all rather than wrong ones.
- How hard a set was is optional, and so is the coach's target for it. Each coach chooses at `/settings` whether they and all their clients see it as RIR (reps left) or RPE (effort up to 10). Both are always stored as reps left, so changing the scale changes no other data; `convex/model/effort.ts` and `src/lib/effort.ts` have the rules. An exercise that counts time has no reps left, so in RIR its target is neither shown nor asked for, but it is kept.
- The graphs show the heaviest set of each result, or the most reps or seconds when there is no weight. The newest 52 results are shown.

### Exercise library

Coaches pick exercises from a library of about 900, or create their own. Tapping one puts it in the plan at once, also when the picker is closed before the server has answered; the training shows that until then (`src/lib/adding.ts`). Older plans may still have exercises typed in for a single training: they keep their name and body parts, and everything else about them can be changed. The library comes from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in the public domain. Its names and instructions stay in English; the muscle groups and filters have names in every language of the app.

Fill it once on each deployment. Running it again only writes what changed:

```sh
pnpm exec convex run library:importAll
pnpm exec convex run library:importAll --prod
```

- `SOURCE` in `convex/model/library.ts` pins one version of the dataset. For a newer one, change it and run the import again. Exercises the dataset has dropped stay.
- Pictures are links to the dataset's files on GitHub; none are stored.
- `BODY_PARTS` in `convex/model/bodyParts.ts` has exactly the dataset's muscles. Older exercises may still say "back" or "obliques": they are shown as lats and middle back, and as abdominals.
- A training gets its own copy of the name and the muscles, which stays as it is, and a link to the library for how to do the exercise.

### A coach's own exercises

An exercise a coach adds is in `ownExercises`, found with the same search and filters. Only that coach and their current clients see it: `list` and `get` in `convex/ownExercises.ts` and `whatIs` in `convex/model/ownExercises.ts` check that. The library's own queries are public and never include it.

- A training only points at it (`ownId`), without a copy, so a change shows in every plan at once.
- Deleting one sets `endedAt`. Plans show an "Exercise deleted" card in its place; the results stay and still count on the body map, which needs its muscles.
- A client who changes coaches sees an "Exercise unavailable" card for the previous coach's exercises, and so does the new coach.
- Pictures and videos are links. `videoOf` in `convex/model/videos.ts` knows which YouTube, TikTok and Instagram links can be played, and builds the player's address from the video's id alone. TikTok's shortened links (`vm.tiktok.com`) don't have the id, so they are refused.
- `favorites` has the exercises each coach marked, from the library or their own. Importing the library again changes neither table.

### Made-up client

To try it with a made-up client on the development deployment:

```sh
pnpm exec convex run samples:addClient '{"coachId":"<your id in users>","today":"2026-01-31"}'
pnpm exec convex run samples:removeClients '{"coachId":"<your id in users>"}'
```

## Notifications

A client can get a notification when their coach finishes a review, answers their comment, saves changes to their plan or gives them a new one that starts now, and on Sunday at 18:00 when they haven't sent their weekly report. It is off until they turn it on, at `/settings` or when the app offers it, and each phone or computer is turned on by itself. Signing out turns it off there. On an iPhone it needs the app on the home screen.

A coach can get one a day before a note's deadline and one when it is due.

- `convex/model/notifications.ts` has the kinds and their texts. They can be on a locked screen, so they say no names, results or anything that was written. A new kind needs its texts there and a call of `notify` where it happens.
- `reports.tellDue` tells about the report. It runs at every full hour and finds the devices whose own clock is then between 18:00 and 19:00 on a Sunday, by the `utcOffset` in `pushDevices`, which the app keeps right whenever it is open.
- `notebook.remind` tells about a note's deadline. Both moments are scheduled when the deadline is saved (`arrangeReminders`), and the note is looked at again when they come.
- `convex/push.ts` sends them, and `public/push.js`, a part of the service worker, shows them and opens what they are about. There is no service worker in `pnpm dev`: to try them, use `pnpm build` and `pnpm preview`.

### Setting them up

Each Convex deployment needs a pair of keys. Without them nobody is offered notifications.

1. Make a pair with `pnpm exec web-push generate-vapid-keys`. It prints both keys; keep the private one to yourself. Production must not have the pair of the development deployment.
2. Save them as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in the Convex dashboard, under the deployment's environment variables, or with `pnpm exec convex env set`, with `--prod` for production.
3. Open the app as a client, turn notifications on in the settings, and finish a review for that client as their coach.

Keep the pair: with another one, everybody has to turn notifications on again.

## Billing plans

What people pay for, as opposed to the training plans coaches write. Everyone is on the `free` plan. The other one, `pro`, is hidden: nothing in the app offers it, and it can't be bought yet.

- `convex/model/billingPlans.ts` lists the plans: who can have them, the price (free, one-time or subscription), and the limits. Add new ones there; nothing else knows the numbers or compares plans.
- `recordingsPerClient` is how many recordings each client of a coach can have stored at a time: 5 on `free`, 50 on `pro`. The coach's plan counts, not the client's. When a paid plan ends, nothing is deleted: a client who has more than 5 can send a new one once they have fewer.
- `billing.current` returns the signed-in user's plan. `hasRoomFor` checks a limit.
- `billing.grant` and `billing.endGrant` move a user to another plan and back. They are internal, meant for a payment provider's webhook. Until there is one, give a coach `pro` by hand: in the Convex dashboard, under Functions, run `billing:grant` with `{"userId": "<their id in users>", "planId": "pro"}`, and `billing:endGrant` with `{"userId": "…"}` to take it back.

## Claude Code

`.claude/settings.json` enables the Convex and Netlify plugins for this repo, which bring both MCP servers and their skills.

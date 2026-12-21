# Body map

Status: built for coaches on a client's page (the week's sets) and in the exercise form. Not built: the map of a whole plan, and the client's own view.

A heatmap on a front and back figure that shows which body parts are covered and which still need work.

## How it works

- An exercise has an **optional** multi-select field, **body parts**. The coach fills it in by tapping the figure or picking from a list.
- An exercise without body parts works as usual. It just doesn't count towards the map.
- **Coach, writing a plan:** the map shows which parts the plan's exercises cover, and which have no exercise yet.
- **Client, during the week:** the map fills in as sets are logged, and shows which parts are still to do.

## Proposed, used for now

- Body parts: neck, traps, shoulders, chest, biceps, triceps, forearms, abdominals, lats, middle back, lower back, glutes, abductors, adductors, quadriceps, hamstrings, calves. They are the muscles of the exercise library's dataset.
- Strength of colour follows the number of sets: 0, 1–3, 4–6, 7 or more.
- Warm-up exercises don't count.
- All body parts picked for an exercise count equally; there is no main and secondary part.

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery } from 'convex/react'
import { GripVertical, Plus, X } from 'lucide-react'
import { useId, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { areSameLifts, MAX_LIFTS, type LiftId } from '../../../convex/model/maxes'
import { MAX_HOW } from '../../../convex/model/tests'
import { Alert } from '../../components/Alert'
import { ADD_BUTTON, INPUT } from '../../components/classes'
import { Leaving } from '../../components/Leaving'
import { MovableList } from '../../components/MovableList'
import { Moving } from '../../components/Moving'
import { Said } from '../../components/Said'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { chooseProblem, type Lift, type Maxes } from '../../lib/maxes'
import { nameOf } from '../../lib/progress'
import { isTestChanged } from '../../lib/tests'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { PickExerciseSheet } from '../client/PickExerciseSheet'

/** Inside its row, which hides what is outside while it closes. */
const FOCUS = 'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-action'

/**
 * The coach's form for the max lifts of a client: how to do the test, and the exercises in their order,
 * from the library, the coach's own ones or the client's plan. What wasn't touched follows changes made
 * elsewhere, and saving over such a change is refused once, so that the coach checks it first.
 */
export function ChooseLifts({
  clientId,
  firstName,
  maxes,
  onSaved,
  onClose,
}: {
  clientId: Id<'users'>
  /** The client's, as the coach calls them. */
  firstName: string | null
  /** As they are now. */
  maxes: Maxes
  /** Gets what to say to a screen reader. */
  onSaved: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const suggested = useQuery(api.maxes.suggested, { clientId })
  const now = { how: maxes.how, exercises: maxes.exercises.map((exercise) => exercise.id) }
  const [seen, setSeen] = useState(now)
  const [openedWith] = useState(now.exercises)
  const [typedHow, setTypedHow] = useState<string | null>(null)
  /** Once the list is touched: every exercise there was on it, those taken off included, as they close in their place. */
  const [touched, setTouched] = useState<LiftId[] | null>(null)
  const [takenOff, setTakenOff] = useState<ReadonlySet<LiftId>>(new Set())
  /** Those that were taken off at any time, also when they are back. */
  const [everOff, setEverOff] = useState<LiftId[]>([])
  /** Every one that was added here, once for each time. */
  const [picked, setPicked] = useState<Lift[]>([])
  /** The last one that was picked while it was on the list; its message stays while it closes. */
  const [already, setAlready] = useState<{ lift: Lift; isShown: boolean } | null>(null)
  const [isPicking, setIsPicking] = useState(false)
  const [said, setSaid] = useState('')
  const [isMissing, setIsMissing] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)

  const rows = touched ?? now.exercises
  const exercises = rows.filter((each) => !takenOff.has(each))
  const how = typedHow ?? now.how ?? t('maxes.how')
  const known: Lift[] = [...maxes.exercises, ...maxes.others, ...(suggested ?? []), ...picked]
  const nameOfId = (each: LiftId) => {
    const lift = known.find((one) => one.id === each)
    return lift ? nameOf(lift, t) : ''
  }
  // Without those that were on the list all along, so that the rest can close in their place.
  const offered = (suggested ?? []).filter((lift) => !openedWith.includes(lift.id) || everOff.includes(lift.id))
  const isOffering = offered.some((lift) => !exercises.includes(lift.id))
  const isFull = exercises.length >= MAX_LIFTS
  const tooMany = t('maxes.tooMany', { max: MAX_LIFTS })
  const isChanged = now.how !== seen.how || !areSameLifts(now.exercises, seen.exercises)

  const choose = useMutation(api.maxes.choose)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      // The app's own words stay in each person's language.
      const text = how.trim() === t('maxes.how') ? null : how
      try {
        await choose({ clientId, how: text, exercises, seen })
      } catch (error) {
        if (isTestChanged(error)) setSeen(now)
        throw error
      }
      onSaved(t('tests.adjusted', { test: t('maxes.name') }))
      close()
    },
    (error) => chooseProblem(error, t),
  )
  const failure = isMissing ? t('tests.howMissing') : problem
  const hideAlready = () => setAlready((last) => last && { ...last, isShown: false })
  const change = (next: LiftId[], off: ReadonlySet<LiftId> = takenOff) => {
    setTouched(next)
    setTakenOff(off)
    hideAlready()
    forget()
  }
  const add = (lift: Lift) => {
    if (exercises.includes(lift.id)) {
      setAlready({ lift, isShown: true })
      return setSaid(t('maxes.already', { name: nameOf(lift, t) }))
    }
    if (isFull) return setSaid(tooMany)
    setPicked([...picked, lift])
    change([...rows.filter((each) => each !== lift.id), lift.id], new Set([...takenOff].filter((each) => each !== lift.id)))
    setSaid(t('tests.added', { test: nameOf(lift, t) }))
  }
  const takeOff = (each: LiftId) => {
    change(rows, new Set([...takenOff, each]))
    setEverOff([...everOff, each])
    setSaid(t('tests.wasTakenOff', { test: nameOfId(each) }))
  }

  return (
    <Sheet title={firstName ? t('maxes.chooseFor', { name: firstName }) : t('maxes.chooseForNoName')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        onSubmit={(event) => {
          event.preventDefault()
          setIsMissing(how.trim() === '')
          if (how.trim() !== '') void save()
        }}
        className="flex flex-col gap-6"
      >
        <Said text={said} />
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor={`${id}-how`} className="font-semibold md:text-xl">
              {t('tests.how')}
            </label>
            <textarea
              id={`${id}-how`}
              rows={3}
              required
              maxLength={MAX_HOW}
              value={how}
              onChange={(event) => {
                setTypedHow(event.target.value)
                setIsMissing(false)
                forget()
              }}
              className={`${INPUT} py-3`}
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
            <section aria-labelledby={`${id}-chosen`} className="flex min-w-0 flex-col gap-3">
              <h3 id={`${id}-chosen`} className="text-xl font-extrabold md:text-2xl">
                {t('workout.exercises')}
              </h3>
              <div className="flex flex-col">
                <MovableList
                  ids={exercises}
                  nameOf={nameOfId}
                  // Those taken off are closed by now, so it doesn't matter where they are.
                  onMove={(next) => change([...next, ...rows.filter((each) => takenOff.has(each))])}
                >
                  <ul className="flex flex-col">
                    {rows.map((each) => (
                      <LiftRow
                        // One that comes back is a new row: moved to the end, the old one would open without motion.
                        key={`${each}-${picked.filter((lift) => lift.id === each).length}`}
                        id={each}
                        name={nameOfId(each)}
                        isGone={takenOff.has(each)}
                        isNew={!openedWith.includes(each) || picked.some((lift) => lift.id === each)}
                        canMove={exercises.length > 1}
                        onTakeOff={(event) => {
                          focusNext(event, addButton.current)
                          takeOff(each)
                        }}
                      />
                    ))}
                  </ul>
                </MovableList>
                {/* Off without `disabled`, here and in the plan's, so that the focus isn't lost with the last one there is room for. */}
                <button
                  ref={addButton}
                  type="button"
                  aria-disabled={isFull}
                  onClick={() => {
                    if (isFull) return setSaid(tooMany)
                    hideAlready()
                    setIsPicking(true)
                  }}
                  className={`${ADD_BUTTON} aria-disabled:cursor-default aria-disabled:opacity-60`}
                >
                  {t('client.addExercise')}
                </button>
                <Leaving isGone={!isFull}>
                  <p className="pt-2 md:text-lg">{tooMany}</p>
                </Leaving>
                <Leaving isGone={!already?.isShown}>
                  <p className="pt-2 wrap-anywhere md:text-lg">{already && t('maxes.already', { name: nameOf(already.lift, t) })}</p>
                </Leaving>
              </div>
            </section>
            {offered.length > 0 && (
              <section aria-labelledby={`${id}-plan`} className="flex min-w-0 flex-col gap-3">
                <Leaving isGone={!isOffering}>
                  <h3 id={`${id}-plan`} className="text-xl font-extrabold md:text-2xl">
                    {firstName ? t('maxes.fromPlan', { name: firstName }) : t('maxes.fromPlanNoName')}
                  </h3>
                </Leaving>
                <ul className="flex flex-col">
                  {offered.map((lift) => (
                    <li key={lift.id}>
                      <Leaving isGone={exercises.includes(lift.id)} isNew={openedWith.includes(lift.id)}>
                        <div className="flex pb-2">
                          <button
                            type="button"
                            aria-disabled={isFull}
                            aria-label={t('maxes.add', { name: lift.name })}
                            onClick={(event) => {
                              if (!isFull) focusNext(event, addButton.current)
                              add(lift)
                            }}
                            className={`flex min-h-14 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 bg-quiet px-4 py-2 text-left text-lg leading-snug font-semibold wrap-anywhere aria-disabled:cursor-default aria-disabled:opacity-60 ${FOCUS}`}
                          >
                            {lift.name}
                            <Plus aria-hidden className="size-6 flex-none" />
                          </button>
                        </div>
                      </Leaving>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
        {/* While it is being saved, the change is the one made here. */}
        {isChanged && state !== 'saving' && <Alert>{t('tests.changedMeanwhile')}</Alert>}
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} />
      </Moving>
      {isPicking && (
        <PickExerciseSheet
          title={t('client.addExercise')}
          onPick={async (exercise) => {
            add(exercise)
            setIsPicking(false)
          }}
          onClose={() => setIsPicking(false)}
        />
      )}
    </Sheet>
  )
}

/** Before a row goes with the button that has the focus: on to the same one in the next row, else the one before, else `rest`. */
function focusNext({ currentTarget }: MouseEvent<HTMLElement>, rest: HTMLElement | null) {
  const row = currentTarget.closest('li')!
  const near = (step: 'nextElementSibling' | 'previousElementSibling') => {
    let next = row[step]
    while (next?.querySelector('[inert]')) next = next[step]
    return next && [...next.querySelectorAll<HTMLElement>('button')].at(-1)
  }
  ;(near('nextElementSibling') ?? near('previousElementSibling') ?? rest)?.focus({ preventScroll: true })
}

function LiftRow({
  id,
  name,
  isGone,
  isNew,
  canMove,
  onTakeOff,
}: {
  id: LiftId
  name: string
  isGone: boolean
  isNew: boolean
  canMove: boolean
  onTakeOff: (event: MouseEvent<HTMLElement>) => void
}) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: isGone })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`relative ${isDragging ? 'z-20' : ''}`}>
      <Leaving isGone={isGone} isNew={isNew}>
        <div className="pb-2">
          <div className={`flex items-stretch gap-1 p-1 ${isDragging ? 'bg-white outline-2 -outline-offset-2 outline-ink' : 'bg-quiet'}`}>
            {canMove && (
              <button
                ref={setActivatorNodeRef}
                type="button"
                {...attributes}
                {...listeners}
                aria-label={t('client.moveExercise', { name })}
                className={`flex w-11 flex-none cursor-grab touch-none items-center justify-center hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`}
              >
                <GripVertical aria-hidden className="size-6" />
              </button>
            )}
            <span className={`flex min-w-0 flex-1 items-center py-1 text-lg leading-snug font-semibold wrap-anywhere ${canMove ? '' : 'pl-3'}`}>{name}</span>
            <button
              type="button"
              aria-label={t('maxes.takeOff', { name })}
              onClick={onTakeOff}
              className={`flex min-h-12 w-12 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white ${FOCUS}`}
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      </Leaving>
    </li>
  )
}

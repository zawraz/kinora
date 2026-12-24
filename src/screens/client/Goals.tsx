import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { CircleCheck, Flag, Pencil, Plus } from 'lucide-react'
import { useRef, useState, type ComponentType, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Alert } from '../../components/Alert'
import { Block, Blocks } from '../../components/Block'
import { Button } from '../../components/Button'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { TickRow } from '../../components/TickRow'
import { currentLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { goalProblem } from '../../lib/goals'
import { clientPath, goBack, GOALS, goTo } from '../../lib/path'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useFocusOnMore } from '../../lib/useFocusOnMore'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { GoalSheet } from './GoalSheet'

type Goal = NonNullable<FunctionReturnType<typeof api.goals.ofClient>>['current'][number]

/** How many reached goals come at a time. */
const REACHED_AT_ONCE = 10
/** The colour of the block with the reached goals. */
const REACHED_LOOK = 'bg-card-c'
const SMALL_BUTTON =
  'flex w-12 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** All of a client's goals for their coach, who keeps them. */
export function ClientGoals({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const goals = useQuery(api.goals.ofClient, { clientId })
  const [isAdding, setIsAdding] = useState(false)
  const [said, setSaid] = useState('')
  if (goals === undefined) return <Message>{t('backend.connecting')}</Message>
  if (goals === null) return <ClientNotFound onBack={goBack} />
  const { id, name, current } = goals
  return (
    <Page>
      <ClientHeader
        name={t('goals.title')}
        text={name ?? t('home.noName')}
        action={<Button onClick={() => setIsAdding(true)}>{t('goals.add')}</Button>}
        onBack={goBack}
      />
      <Said text={said} />
      <Blocks>
        <Block title={t('goals.current')} aside={<Count number={current.length} />}>
          <GoalsToTick goals={current} canChange onSay={setSaid} />
          {current.length > 0 && <p>{t('goals.hint')}</p>}
        </Block>
        <Block title={t('goals.reached')} look={REACHED_LOOK}>
          <ReachedToUntick clientId={id} onSay={setSaid} />
        </Block>
      </Blocks>
      {isAdding && <NewGoal clientId={id} onClose={() => setIsAdding(false)} />}
    </Page>
  )
}

/** All of a client's own goals, to read. */
export function Goals({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const goals = useQuery(api.goals.ofClient, { clientId })
  if (!goals) return <Message>{t('backend.connecting')}</Message>
  const { current } = goals
  return (
    <Page>
      <PageHeader title={t('goals.yours')} />
      <Blocks>
        <Block title={t('goals.current')} aside={<Count number={current.length} />}>
          {current.length > 0 ? <GoalsToRead goals={current} /> : <p className="text-lg">{t('goals.none')}</p>}
        </Block>
        <Block title={t('goals.reached')} look={REACHED_LOOK}>
          <ReachedToRead clientId={clientId} />
        </Block>
      </Blocks>
    </Page>
  )
}

/** The current goals in About, where the coach can tick them off and add one. */
export function ClientGoalsNow({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const goals = useQuery(api.goals.ofClient, { clientId })
  const [isAdding, setIsAdding] = useState(false)
  const [said, setSaid] = useState('')
  if (!goals) return null
  return (
    <Block
      title={t('goals.now')}
      aside={
        <button type="button" aria-label={t('goals.add')} className={`h-12 ${SMALL_BUTTON}`} onClick={() => setIsAdding(true)}>
          <Plus aria-hidden className="size-5" />
        </button>
      }
    >
      <Said text={said} />
      <GoalsToTick goals={goals.current} onSay={setSaid} />
      <AllGoals path={clientPath(clientId, 'goals')} />
      {isAdding && <NewGoal clientId={clientId} onClose={() => setIsAdding(false)} />}
    </Block>
  )
}

/** The current goals on the client's main screen. Nothing until they have had a goal. */
export function GoalsNow({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const goals = useQuery(api.goals.ofClient, { clientId })
  if (!goals || (goals.current.length === 0 && !goals.hasReached)) return null
  return (
    <Block title={t('goals.now')}>
      {goals.current.length > 0 ? (
        <GoalsToRead goals={goals.current} isSmall />
      ) : (
        <p className="text-lg">{t('goals.none')}</p>
      )}
      <AllGoals path={GOALS} />
    </Block>
  )
}

function AllGoals({ path }: { path: string }) {
  const { t } = useTranslation()
  return (
    <Button look="quiet" className="min-h-12! self-start py-2" onClick={() => goTo(path)}>
      {t('goals.all')}
    </Button>
  )
}

const Count = ({ number }: { number: number }) =>
  number > 0 && <strong className="flex-none text-xl font-extrabold">{number}</strong>

/** What has just happened to a goal, for a screen reader. */
const Said = ({ text }: { text: string }) => (
  <p role="status" className="sr-only">
    {text}
  </p>
)

function NewGoal({ clientId, onClose }: { clientId: Id<'users'>; onClose: () => void }) {
  const create = useMutation(api.goals.create)
  return <GoalSheet onSave={(text) => create({ clientId, text, date: today() })} onClose={onClose} />
}

/**
 * Ticks a goal off or back on, after which it leaves its list, and tells how it went: `alert` on the
 * screen when it failed, `onSay` for a screen reader when it is done.
 */
function useTicking<Ticked extends { id: Id<'goals'>; text: string }>(
  change: (goal: Ticked) => Promise<unknown>,
  done: 'goals.wasReached' | 'goals.isCurrentAgain',
  onSay: (text: string) => void,
) {
  const { t } = useTranslation()
  const [problem, setProblem] = useState<string | null>(null)
  const { save, state } = useSaving(async (goal: Ticked) => {
    onSay('')
    setProblem(null)
    try {
      await change(goal)
    } catch (error) {
      const known = goalProblem(error, t)
      if (!known) throw error
      setProblem(known)
      return
    }
    onSay(t(done, { name: goal.text }))
  })
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)
  return { tick: (goal: Ticked) => void save(goal), alert: failure && <Alert>{failure}</Alert> }
}

/**
 * The current goals, for the coach to tick off, and to change or delete with `canChange`. One whose
 * form is open stays until it is closed.
 */
function GoalsToTick({
  goals,
  canChange = false,
  onSay,
}: {
  goals: Goal[]
  canChange?: boolean
  onSay: (text: string) => void
}) {
  const { t } = useTranslation()
  const now = useToday()
  const { list, rest, leave } = useFocusAfterLeaving<HTMLDivElement>()
  const [changed, setChanged] = useState<Id<'goals'> | null>(null)
  const open = useOpenItem(goals, changed)
  const shown = withOpen(goals, open, 'newest')
  const reach = useMutation(api.goals.reach)
  const update = useMutation(api.goals.update)
  const remove = useMutation(api.goals.remove)
  const { tick, alert } = useTicking(
    ({ id }: Goal) => leave(id, () => reach({ id, date: today() })),
    'goals.wasReached',
    onSay,
  )

  return (
    <div ref={rest} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      {alert}
      {shown.length === 0 && <p className="text-lg">{t('goals.none')}</p>}
      {shown.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {shown.map((goal) => (
            <li key={goal.id} data-id={goal.id} tabIndex={-1} className="flex gap-2 outline-none">
              <TickRow
                text={goal.text}
                note={t('goals.since', { date: formatPastDay(goal.addedOn, now, currentLanguage()) })}
                isTicked={false}
                onTick={() => tick(goal)}
              />
              {canChange && (
                <button
                  type="button"
                  aria-label={t('goals.change', { name: goal.text })}
                  className={SMALL_BUTTON}
                  onClick={() => setChanged(goal.id)}
                >
                  <Pencil aria-hidden className="size-5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <GoalSheet
          key={open.id}
          initial={open.text}
          onSave={(text) => update({ id: open.id, text })}
          onRemove={async () => {
            onSay('')
            await leave(open.id, () => remove({ id: open.id }))
            onSay(t('goals.wasRemoved'))
          }}
          onClose={() => setChanged(null)}
        />
      )}
    </div>
  )
}

/** The goals a client has reached, a few at a time, for `list`. `after` goes below it. */
function useReached(clientId: Id<'users'>, list: RefObject<HTMLUListElement | null>) {
  const { t } = useTranslation()
  const { results, status, loadMore } = usePaginatedQuery(api.goals.reached, { clientId }, { initialNumItems: REACHED_AT_ONCE })
  const focusOnMore = useFocusOnMore(list, status === 'Exhausted')
  // Those shown may all be gone while there are older ones to load.
  const isEmpty = results.length === 0 && status === 'Exhausted'
  const more = (status === 'CanLoadMore' || status === 'LoadingMore') && (
    <Button
      look="quiet"
      className="min-h-12! self-start py-2"
      disabled={status === 'LoadingMore'}
      onClick={(event) => {
        focusOnMore(event.currentTarget)
        loadMore(REACHED_AT_ONCE)
      }}
    >
      {t('comments.more')}
    </Button>
  )
  return { reached: results, after: isEmpty ? <p className="text-lg">{t('goals.noneReached')}</p> : more }
}

/** The reached goals for the coach: unticking one makes it current again. */
function ReachedToUntick({ clientId, onSay }: { clientId: Id<'users'>; onSay: (text: string) => void }) {
  const now = useToday()
  const { list, rest, leave } = useFocusAfterLeaving<HTMLDivElement>()
  const { reached, after } = useReached(clientId, list)
  const unreach = useMutation(api.goals.unreach)
  const { tick: untick, alert } = useTicking(
    ({ id }: (typeof reached)[number]) => leave(id, () => unreach({ id })),
    'goals.isCurrentAgain',
    onSay,
  )

  return (
    <div ref={rest} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      {alert}
      {reached.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {reached.map((goal) => (
            <li key={goal.id} data-id={goal.id} tabIndex={-1} className="flex outline-none">
              <TickRow
                text={goal.text}
                note={formatPastDay(goal.reachedOn, now, currentLanguage())}
                isTicked
                onTick={() => untick(goal)}
              />
            </li>
          ))}
        </ul>
      )}
      {after}
    </div>
  )
}

function ReachedToRead({ clientId }: { clientId: Id<'users'> }) {
  const now = useToday()
  const list = useRef<HTMLUListElement>(null)
  const { reached, after } = useReached(clientId, list)
  return (
    <>
      {reached.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {reached.map(({ id, text, reachedOn }) => (
            <GoalRow key={id} id={id} icon={CircleCheck} text={text} look="bg-white/60">
              {formatPastDay(reachedOn, now, currentLanguage())}
            </GoalRow>
          ))}
        </ul>
      )}
      {after}
    </>
  )
}

function GoalsToRead({ goals, isSmall }: { goals: Goal[]; isSmall?: boolean }) {
  const { t } = useTranslation()
  const now = useToday()
  return (
    <ul className="flex flex-col gap-2">
      {goals.map(({ id, text, addedOn }) => (
        <GoalRow key={id} id={id} icon={Flag} text={text} look="bg-quiet" isSmall={isSmall}>
          {t('goals.since', { date: formatPastDay(addedOn, now, currentLanguage()) })}
        </GoalRow>
      ))}
    </ul>
  )
}

/** A goal to read, with its date (`children`) under it. */
function GoalRow({
  id,
  icon: Icon,
  text,
  look,
  isSmall = false,
  children,
}: {
  id: Id<'goals'>
  icon: ComponentType<{ className?: string }>
  text: string
  /** Its colour. */
  look: string
  /** With a smaller icon, on the main screen. */
  isSmall?: boolean
  children: ReactNode
}) {
  return (
    <li data-id={id} tabIndex={-1} className={`flex items-center gap-3 px-4 py-2 outline-none ${look}`}>
      <Icon aria-hidden className={`flex-none ${isSmall ? 'size-5' : 'size-6'}`} />
      <span className="min-w-0">
        <strong className="block text-lg leading-snug wrap-anywhere">{text}</strong> {children}
      </span>
    </li>
  )
}

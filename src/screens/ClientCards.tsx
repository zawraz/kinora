import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import {
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  GripVertical,
  MessageCircle,
  Pencil,
  Settings,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { MAX_CARD_REMARKS } from '../../convex/model/comments'
import { MAX_CARD_RECORDINGS } from '../../convex/model/recordings'
import { Alert } from '../components/Alert'
import { BadgeLine, TipBadge } from '../components/Badge'
import { Button } from '../components/Button'
import { ChangeBadge } from '../components/ChangeBadge'
import { FADE } from '../components/classes'
import { Leaving } from '../components/Leaving'
import { Moving } from '../components/Moving'
import { currentLanguage } from '../i18n'
import { formatWeek } from '../lib/dates'
import { upAndDownInOneColumn } from '../lib/dragging'
import { clientPath, goTo, recordingsPath, type ClientPageName } from '../lib/path'
import { remarkCount } from '../lib/remarks'
import { answerText } from '../lib/report'
import { REPORT_ICONS } from '../lib/reportIcons'
import { useIsNarrow } from '../lib/useIsPhone'
import { useOpenTip } from '../lib/useOpenTip'
import { useSaving } from '../lib/useSaving'
import { useSlide } from '../lib/useSlide'
import { ClientSettings } from './ClientSettings'

type ClientSummary = FunctionReturnType<typeof api.coachings.board>[number]

/** The groups the cards are in, from the top. All but the last wait for the coach, and a line is below them. */
const GROUPS = ['noTraining', 'review', 'message', 'rest'] as const
type Group = (typeof GROUPS)[number]

/** What brings a client's card to the top, the first that applies; null for one below the line. */
const reasonOf = ({ hasPlan, step, isStepEmpty, toReview, remarks }: ClientSummary) => {
  if (!hasPlan) return 'noPlan'
  if (step === null) return 'plan'
  if (isStepEmpty) return 'week'
  if (toReview > 0) return 'review'
  return remarks.new > 0 ? 'remark' : null
}

function groupOf(client: ClientSummary): Group {
  const reason = reasonOf(client)
  if (reason === null) return 'rest'
  return reason === 'review' ? 'review' : reason === 'remark' ? 'message' : 'noTraining'
}

/** How long the cards wait, unseen, for the app's font before they are measured. */
const FONT_WAIT = 500

/** Whether a list ends above the navigation at the bottom, with the page scrolled to its top. */
function fits(list: HTMLElement) {
  const last = [...list.querySelectorAll(':scope > [data-id]')].at(-1)
  if (!last) return true
  const frame = list.closest('.app-frame')
  const footer = frame ? parseFloat(getComputedStyle(frame).paddingBottom) || 0 : 0
  return last.getBoundingClientRect().bottom + window.scrollY <= window.innerHeight - footer
}

/**
 * A coach's clients as cards, and `last` as one more after them. Those with nothing to train come first,
 * then those with a review waiting, then those who wrote, then the rest, each group in the coach's own
 * order. The grip moves a card within its group: with a mouse, a finger, or space and the arrows.
 * On a phone they start open when all of them fit on the screen, and folded otherwise.
 */
export function ClientCards({ clients, last }: { clients: ClientSummary[]; last: ReactNode }) {
  const { t } = useTranslation()
  const arrange = useMutation(api.coachings.arrange)
  // Shown at once, until the server's order arrives.
  const [moved, setMoved] = useState<ClientSummary['id'][] | null>(null)
  const { save, state } = useSaving(async (clientIds: ClientSummary['id'][]) => {
    try {
      await arrange({ clientIds })
    } catch (error) {
      setMoved(null)
      throw error
    }
  })
  const serverOrder = clients.map(({ id }) => id).join()
  useEffect(() => setMoved(null), [serverOrder])
  const order = moved ?? clients.map(({ id }) => id)
  const groups = new Map(clients.map((client) => [client.id, groupOf(client)]))
  const inGroup = (group: Group | undefined) => order.filter((id) => groups.get(id) === group)
  const ids = GROUPS.flatMap(inGroup)
  const shown = ids.flatMap((id) => clients.find((client) => client.id === id) ?? [])
  const waiting = ids.length - inGroup('rest').length
  const tips = useOpenTip()
  const list = useRef<HTMLUListElement>(null)
  useSlide(list, ids.join(), moved !== null)
  // Measured open, before anything is drawn, and only once: nothing folds by itself while the coach is looking.
  const folds = useIsNarrow()
  const [startOpen, setStartOpen] = useState<boolean | null>(null)
  useLayoutEffect(() => {
    if (!folds || startOpen !== null || !list.current) return
    const measure = () => list.current && setStartOpen(fits(list.current))
    // On a first visit the words can still be in another font, which takes less room. Only now does it start to load.
    list.current.getBoundingClientRect()
    if (document.fonts?.status !== 'loading') return void measure()
    let isOver = false
    const late = setTimeout(measure, FONT_WAIT)
    void document.fonts.ready.then(() => !isOver && measure())
    return () => {
      isOver = true
      clearTimeout(late)
    }
  }, [folds, startOpen])
  const isMeasuring = folds && startOpen === null
  // While a card is held, only its own group takes it.
  const [held, setHeld] = useState<Group | null>(null)
  const groupWith = (id: unknown) => inGroup(groups.get(id as ClientSummary['id']))

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const drop = ({ active, over }: DragEndEvent) => {
    setHeld(null)
    const group = groupWith(active.id)
    const [from, to] = [active, over].map((each) => group.findIndex((id) => id === each?.id))
    if (from === to || to === -1) return
    const arranged = arrayMove(group, from, to)
    // The others keep their places, for when what brought someone to the top is done.
    const next = order.map((id) => (group.includes(id) ? arranged.shift()! : id))
    setMoved(next)
    void save(next)
  }

  const nameOf = (id: unknown) => clients.find((client) => client.id === id)?.name ?? t('home.noName')
  // Within the group, as a card can't leave it.
  const placeOf = (id: unknown) => ({ place: groupWith(id).findIndex((each) => each === id) + 1, all: groupWith(id).length })
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('home.moving', { name: nameOf(active.id), ...placeOf(active.id) }),
    onDragOver: ({ active, over }) => (over ? t('home.movedTo', { name: nameOf(active.id), ...placeOf(over.id) }) : undefined),
    onDragEnd: ({ active, over }) => t('home.dropped', { name: nameOf(active.id), ...placeOf((over ?? active).id) }),
    onDragCancel: ({ active }) => t('home.moveCancelled', { name: nameOf(active.id) }),
  }

  return (
    <Moving className="flex flex-col gap-6 md:gap-8">
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[upAndDownInOneColumn]}
        onDragStart={({ active }) => setHeld(groups.get(active.id as ClientSummary['id']) ?? null)}
        onDragEnd={drop}
        onDragCancel={() => setHeld(null)}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('home.moveHint') } }}
      >
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <ul ref={list} className={`grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] md:gap-4 ${isMeasuring ? 'invisible' : ''}`}>
            {shown.map((client, index) => (
              // As new cards when they don't fit, so that they are folded at once instead of closing.
              <Fragment key={startOpen === false ? `${client.id}:folded` : client.id}>
                {index > 0 && index === waiting && <li aria-hidden className="col-span-full my-2 border-t-3 border-ink md:my-3" />}
                <ClientCard
                  client={client}
                  canMove={clients.length > 1}
                  folds={folds}
                  startsOpen={startOpen !== false}
                  isOutOfReach={held !== null && held !== groups.get(client.id)}
                  tips={tips}
                />
              </Fragment>
            ))}
            <li>{last}</li>
          </ul>
        </SortableContext>
      </DndContext>
    </Moving>
  )
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/** What a client's card can point out, most important first. */
const KINDS = ['remark', 'plan', 'noPlan', 'week', 'unsaved', 'review', 'recording', 'remarks'] as const
type Kind = (typeof KINDS)[number]

type CardBadge = { kind: Kind; icon: LucideIcon; label: string; tip: string; count?: number | string; isUrgent: boolean }

/** A part of a card that needs the coach's attention: the card itself stays white. */
const ATTENTION = 'border-2 border-ink bg-signal px-3 py-2.5'

const FOLDED = 'max-md:hidden max-md:opacity-0'

/**
 * How a client is doing. What needs the coach is yellow: that there is nothing to train, the problems in
 * the report and the words of a new message. On a phone a card can be folded to its badges, the bar
 * and the problems as icons. A click anywhere on it opens the client, apart from its badges and buttons.
 */
function ClientCard({
  client,
  canMove,
  folds,
  startsOpen,
  isOutOfReach,
  tips,
}: {
  client: ClientSummary
  canMove: boolean
  /** Only a phone folds the cards; a wider screen has room for all of each. */
  folds: boolean
  startsOpen: boolean
  /** Whether a card of another group is held, which can't be put here. */
  isOutOfReach: boolean
  tips: ReturnType<typeof useOpenTip>
}) {
  const { t } = useTranslation()
  const { id, step, steps, completed, skipped, all, toReview, remarks, recordings, hasPlan, isStepEmpty, isUnsaved, isPeriodized, mesocycle } = client
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: { droppable: isOutOfReach },
  })
  const name = client.name ?? t('home.noName')
  const [isSetting, setIsSetting] = useState(false)
  const [isUnfolded, setIsUnfolded] = useState(startsOpen)
  const isOpen = isUnfolded || !folds
  const rest = useId()
  const isOver = hasPlan && step === null
  /** Why there is nothing to train; null when there is. */
  const nothing = !hasPlan ? t('home.noPlan') : isOver ? t('cycle.over') : isStepEmpty ? t('home.emptyWeek') : null
  const open = () => goTo(clientPath(id))

  const newCount = remarkCount(remarks.new, undefined, MAX_CARD_REMARKS)
  const currentCount = remarkCount(remarks.current, undefined, MAX_CARD_REMARKS)
  const recordingCount = remarkCount(recordings.new, undefined, MAX_CARD_RECORDINGS)

  const shown: Record<Kind, boolean> = {
    remark: remarks.new > 0,
    plan: isOver,
    noPlan: !hasPlan,
    week: isStepEmpty,
    unsaved: isUnsaved,
    review: toReview > 0,
    recording: recordings.new > 0,
    remarks: remarks.current > 0,
  }
  const badges = KINDS.filter((kind) => shown[kind]).map((kind): CardBadge => {
    switch (kind) {
      case 'remark':
        return { kind, icon: MessageCircle, label: t('remarks.newCount', { number: newCount }), tip: t('home.newRemarksTip'), count: newCount, isUrgent: true }
      case 'plan':
        return { kind, icon: CircleAlert, label: t('home.needsPlan'), tip: t('home.needsPlanTip'), isUrgent: true }
      case 'noPlan':
        return { kind, icon: CircleAlert, label: t('home.noPlan'), tip: t('home.noPlanTip'), isUrgent: true }
      case 'week':
        return { kind, icon: CircleAlert, label: t('home.emptyWeek'), tip: t('home.emptyWeekTip'), isUrgent: true }
      case 'unsaved':
        return { kind, icon: Pencil, label: t('home.unsaved'), tip: t('home.unsavedTip'), isUrgent: false }
      case 'review':
        return { kind, icon: ClipboardCheck, label: t('home.toReview', { number: toReview }), tip: t('home.toReviewTip'), count: toReview, isUrgent: false }
      case 'recording':
        return { kind, icon: Video, label: t('home.newRecordings', { number: recordingCount }), tip: t('home.newRecordingsTip'), count: recordingCount, isUrgent: false }
      case 'remarks':
        return { kind, icon: MessageCircle, label: t('remarks.currentCount', { number: currentCount }), tip: t('home.currentRemarksTip'), count: currentCount, isUrgent: false }
    }
  })
  // The button is for what brought the card to the top; below the line, for its most important badge.
  const top = reasonOf(client) ?? badges[0]?.kind
  // Current remarks only wait to be settled: they never take the button.
  const action = top && top !== 'remarks' ? ACTIONS[top] : null
  const hasTip = badges.some(({ kind }) => tips.open === `${id}:${kind}`)

  const icons = <ReportIcons report={client.report} isShown={!isOpen} />
  const more = (
    <>
      {!hasPlan && <p className={`text-lg font-semibold ${ATTENTION}`}>{nothing}</p>}
      <CardReport report={client.report} />
      {remarks.newest !== null && (
        // Three lines are cut off inside the box, so that no fourth one shows in its padding.
        <div className={ATTENTION}>
          <span className="sr-only">{t('home.newestRemark')}</span>
          <p className="line-clamp-3 text-lg leading-snug font-semibold wrap-anywhere">{t('report.quoted', { text: remarks.newest })}</p>
        </div>
      )}
      {action && (
        <Button
          className="relative z-10 mt-auto min-h-12! py-2"
          aria-label={t('home.actionOf', { action: t(action.label, { count: remarks.new }), name })}
          onClick={() =>
            goTo(
              top === 'recording' && recordings.newest
                ? recordingsPath(id, recordings.newest.exerciseId, recordings.newest.step)
                : clientPath(id, action.page),
            )
          }
        >
          {t(action.label, { count: remarks.new })}
        </Button>
      )}
    </>
  )

  return (
    <li
      ref={setNodeRef}
      data-id={id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex min-w-0 flex-col gap-3 slab p-4 hover:z-10 focus-within:z-10 md:p-5 bg-card-a md:hover:-translate-[3px] md:hover:shadow-[9px_9px_0_var(--color-ink)] ${isDragging ? 'z-10 shadow-xl' : ''} ${hasTip ? 'z-10' : ''}`}
    >
      <div className="flex items-center gap-2 max-md:gap-0">
        <button
          type="button"
          onClick={open}
          className={`min-h-11 min-w-0 cursor-pointer px-1 text-left text-xl font-extrabold wrap-anywhere after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-3 focus-visible:after:outline-action md:text-2xl`}
        >
          {name}
        </button>
        <button
          type="button"
          aria-label={t('home.settings', { name })}
          onClick={() => setIsSetting(true)}
          className={`relative z-10 -my-2 -ml-1 flex size-11 flex-none cursor-pointer items-center justify-center hover:bg-ink/10 ${FADE} ${isOpen ? '' : FOLDED} ${FOCUS}`}
        >
          <Settings aria-hidden className="size-5" />
        </button>
        <span className="flex-1" />
        {canMove && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={t('home.move', { name })}
            className={`relative z-10 -my-2 -mr-2 flex size-11 flex-none cursor-grab touch-none items-center justify-center hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`}
          >
            <GripVertical aria-hidden className="size-6" />
          </button>
        )}
        {folds && (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={rest}
            aria-label={t('home.details', { name })}
            onClick={() => setIsUnfolded(!isUnfolded)}
            className={`relative z-10 -my-2 -mr-2 flex size-11 flex-none cursor-pointer items-center justify-center ${FOCUS}`}
          >
            <ChevronDown
              aria-hidden
              strokeWidth={2.5}
              className={`size-6 motion-safe:transition-transform motion-safe:duration-(--time-close) motion-safe:ease-fade ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>
        )}
      </div>
      {badges.length > 0 ? (
        <div className="flex items-start justify-between gap-3">
          <BadgeLine>
            {badges.map(({ kind, icon, label, tip, count, isUrgent }) => {
              const key = `${id}:${kind}`
              return (
                <TipBadge
                  key={key}
                  id={key}
                  icon={icon}
                  count={count}
                  label={label}
                  tip={tip}
                  isDark={isUrgent}
                  isOpen={tips.open === key}
                  onToggle={() => tips.toggle(key)}
                />
              )
            })}
          </BadgeLine>
          {folds && icons}
        </div>
      ) : (
        folds &&
        problemsIn(client.report).length > 0 && (
          // By themselves they leave no empty line behind.
          <div className="-mt-3">
            <Leaving isGone={isOpen}>
              <div className="flex justify-end pt-3">{icons}</div>
            </Leaving>
          </div>
        )
      )}
      {hasPlan && (
        <div
          className={`flex flex-col border-ink motion-safe:transition-[padding,border-width,background-color] motion-safe:duration-(--time-close) motion-safe:ease-fade ${
            nothing && isOpen ? ATTENTION : 'px-1'
          }`}
        >
          {/* Words only where something is wrong; otherwise the bar is enough. */}
          {nothing && (
            <Leaving isGone={!isOpen}>
              <p className="pb-2 text-lg font-semibold">{nothing}</p>
            </Leaving>
          )}
          <p className="sr-only">
            {!isOver && t(isPeriodized ? 'cycle.week' : 'cycle.round', { number: step, all: steps })}
            {mesocycle && `, ${mesocycle}`} {t('home.doneInCycle', { done: completed, all })} {skipped > 0 && t('home.skipped', { number: skipped })}
          </p>
          <div aria-hidden className="flex h-3.5 overflow-hidden border-2 border-ink bg-white">
            <span className="bg-action" style={{ width: `${(100 * completed) / all}%` }} />
            <span className="bg-grid" style={{ width: `${(100 * skipped) / all}%` }} />
          </div>
        </div>
      )}
      {folds ? (
        <div id={rest} className="-mt-3">
          <Leaving isGone={!isOpen}>
            <div className="flex flex-col gap-3 pt-3">{more}</div>
          </Leaving>
        </div>
      ) : (
        more
      )}
      {isSetting && <ClientSettings clientId={id} name={client.name ?? ''} onClose={() => setIsSetting(false)} />}
    </li>
  )
}

/** The button for what a card points out, and where it leads. */
const ACTIONS = {
  remark: { label: 'home.actions.remarks', page: 'remarks' },
  plan: { label: 'home.actions.plan', page: 'plan' },
  noPlan: { label: 'home.actions.plan', page: 'plan' },
  week: { label: 'home.actions.week', page: 'plan' },
  unsaved: { label: 'home.actions.unsaved', page: 'plan' },
  review: { label: 'home.actions.review', page: 'review' },
  // At the exercise the newest one is of.
  recording: { label: 'home.actions.recording', page: 'plan' },
} as const satisfies Record<Exclude<Kind, 'remarks'>, { label: string; page: ClientPageName }>

/**
 * Two answers from the client's newest weekly report. One that got worse, or is still the worst there
 * is, is yellow. Which week it is about is only for a screen reader. A click on their arrows goes
 * through to the card.
 */
function CardReport({ report }: { report: ClientSummary['report'] }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  if (!report) return <p className="px-1">{t('home.noReport')}</p>
  return (
    <div className="flex flex-col gap-1.5">
      <p className="sr-only">{t('home.reportFor', { week: formatWeek(report.weekStart, language) })}</p>
      {/* Side by side only where the card has room for both, so that no word has to break inside. */}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        {report.shown.map(({ name, change, isProblem }) => {
          const Icon = REPORT_ICONS[name]
          return (
            <div
              key={name}
              className={`flex min-w-0 flex-col gap-0.5 border-2 border-ink px-2.5 py-2 ${isProblem ? 'bg-signal' : 'bg-quiet'}`}
            >
              <dt className="flex min-h-6.5 items-center gap-1.5 text-sm">
                <Icon className="size-4.5 flex-none" />
                <span className="min-w-0 flex-1 wrap-anywhere">{t(`report.shortNames.${name}`)}</span>
                {change && (
                  <span className="pointer-events-none flex">
                    <ChangeBadge change={change} />
                  </span>
                )}
              </dt>
              <dd className="text-lg leading-tight font-bold wrap-anywhere">{answerText(name, report.answers, t, language)}</dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

const problemsIn = (report: ClientSummary['report']) => report?.shown.filter(({ isProblem }) => isProblem) ?? []

/** The answers on a folded card: only the problems, as icons. */
function ReportIcons({ report, isShown }: { report: ClientSummary['report']; isShown: boolean }) {
  const { t } = useTranslation()
  const problems = problemsIn(report)
  if (!report || problems.length === 0) return null
  return (
    <ul aria-label={t('home.problems')} className={`flex flex-none gap-1.5 px-1 ${FADE} ${isShown ? '' : FOLDED}`}>
      {problems.map(({ name }) => {
        const Icon = REPORT_ICONS[name]
        return (
          <li key={name} className="flex size-6 items-center justify-center border-2 border-ink bg-signal">
            <Icon className="size-4" />
            <span className="sr-only">{`${t(`report.names.${name}`)}: ${answerText(name, report.answers, t, currentLanguage())}`}</span>
          </li>
        )
      })}
    </ul>
  )
}

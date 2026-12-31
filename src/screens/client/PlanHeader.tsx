import { ChevronLeft, ChevronRight, ClipboardCheck, Copy, Pencil, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mesocycleOf } from '../../../convex/model/cycles'
import { Back } from '../../components/Back'
import { PLAN_HEADER } from '../../components/classes'
import { clientPath, goTo } from '../../lib/path'
import { hasTrainings, isPrepared, lengthOf, planOfClient, type PlanView } from '../../lib/plan'
import type { ClientPage } from '../../lib/progress'
import { CycleSheet } from './CycleSheet'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** The top of a client's plan: whose it is, how far they are, and what can be done with all of it. */
export function PlanHeader({
  client,
  hasReview,
  onShow,
  onCopy,
  onBack,
}: {
  client: ClientPage
  /** Whether a round waits for a review. */
  hasReview: boolean
  onShow: (step: string) => void
  onCopy: () => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const [isChanging, setIsChanging] = useState(false)
  const plan = planOfClient(client)
  return (
    <div className={PLAN_HEADER}>
      <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-initial md:items-start md:gap-6">
        <div className="min-w-0 flex-1 md:flex-initial">
          <h1 className="text-lg leading-tight font-extrabold tracking-tight wrap-anywhere md:text-4xl">{client.name ?? t('home.noName')}</h1>
          {hasTrainings(client) && <Step plan={plan} onShow={onShow} />}
        </div>
        {(hasReview || hasTrainings(client)) && (
          <div className="flex flex-none gap-2">
            {hasReview && <Action icon={ClipboardCheck} label={t('home.actions.review')} isUrgent onClick={() => goTo(clientPath(client.id, 'review'))} />}
            {hasTrainings(client) && (
              <>
                <Action icon={Pencil} label={t('client.editPlan')} onClick={() => setIsChanging(true)} />
                <Action icon={Copy} label={t('plans.copy')} onClick={onCopy} />
              </>
            )}
          </div>
        )}
      </div>
      <Back className="flex-none" onBack={onBack} />
      {isChanging && <CycleSheet plan={plan} onClose={() => setIsChanging(false)} />}
    </div>
  )
}

/** Only an icon on a phone and a tablet, with its name beside it on a computer. */
export function Action({
  icon: Icon,
  label,
  isUrgent = false,
  isMain = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  /** Yellow, for what waits for the coach. */
  isUrgent?: boolean
  /** Black, for what the screen is there for. */
  isMain?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 border-2 border-ink font-bold lg:px-4 ${isUrgent ? 'bg-signal' : isMain ? 'bg-action text-white' : 'bg-white'} ${FOCUS}`}
    >
      <Icon aria-hidden className="size-5" />
      <span className="max-lg:sr-only">{label}</span>
    </button>
  )
}

/** How far the client is. The weeks of a periodized plan differ, so there it also goes from one to another. */
export function Step({ plan, onShow }: { plan: PlanView; onShow: (step: string) => void }) {
  const { t } = useTranslation()
  const { cycle, steps, current, shown } = plan
  const all = steps.length
  if (cycle.kind === 'simple' && isPrepared(plan)) return <p className="font-semibold md:text-xl">{lengthOf(cycle, t)}</p>
  const placeOf = (step: string | null) => steps.findIndex(({ key }) => key === step)
  if (cycle.kind === 'simple')
    return <p className="font-semibold md:text-xl">{current === null ? t('cycle.over') : t('cycle.round', { number: placeOf(current) + 1, all })}</p>
  const place = placeOf(shown)
  const arrow = (Icon: LucideIcon, label: string, step?: string) => (
    <button
      type="button"
      aria-label={label}
      disabled={!step}
      onClick={() => step && onShow(step)}
      className={`-my-2 flex size-9 flex-none cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-40 ${FOCUS}`}
    >
      <Icon aria-hidden strokeWidth={2.5} className="size-5" />
    </button>
  )
  return (
    <div className="-ml-2 flex items-center pt-1">
      {arrow(ChevronLeft, t('cycle.previousWeek'), steps[place - 1]?.key)}
      {/* The picker itself is invisible over its text, which is as wide as what it says. */}
      <span className="relative flex min-w-0">
        <select
          aria-label={t('cycle.shownWeek')}
          value={shown}
          onChange={(event) => onShow(event.target.value)}
          className="peer absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {steps.map(({ key, trainings, finishedOn }, index) => {
            const block = mesocycleOf(cycle, key)
            const isLighter = block?.microcycles.find((each) => each.key === key)?.isLighter
            return (
              <option key={key} value={key}>
                {[
                  t('cycle.weekNumber', { number: index + 1 }),
                  key === current && t('cycle.now'),
                  block?.name,
                  isLighter && t('cycle.lighter'),
                  !finishedOn && trainings === 0 && t('client.empty'),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </option>
            )
          })}
        </select>
        <span aria-hidden className="truncate font-semibold peer-focus-visible:outline-3 peer-focus-visible:outline-action md:text-xl">
          {[t('cycle.week', { number: place + 1, all }), mesocycleOf(cycle, shown)?.name].filter(Boolean).join(', ')}
        </span>
      </span>
      {arrow(ChevronRight, t('cycle.nextWeek'), steps[place + 1]?.key)}
    </div>
  )
}

import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { currentLanguage } from '../i18n'
import { formatMoment } from '../lib/dates'
import { dismissedNews, dismissNews } from '../lib/dismissedNews'
import { authorName } from '../lib/names'
import { ChangeList } from './ChangeList'

type MyReview = FunctionReturnType<typeof api.reviews.mine>[number]
type SavedPlan = NonNullable<FunctionReturnType<typeof api.savedPlans.newest>>

/**
 * What the client's coach did last, a review or a changed plan, over the page under the header, until the
 * client closes it. One at a time, the newest first. Each comes back only with the coach's next one.
 */
export function CoachToast() {
  const { t } = useTranslation()
  const [review] = useQuery(api.reviews.mine) ?? []
  const plan = useQuery(api.savedPlans.newest)
  const [dismissed, setDismissed] = useState(() => ({ review: dismissedNews('review'), plan: dismissedNews('plan') }))

  const isReview = review && review.id !== dismissed.review
  const isPlan = plan && plan.id !== dismissed.plan
  if (isPlan && !(isReview && review.at > plan.at)) {
    return (
      <Toast key={plan.id} title={t('unsaved.changed')} onClose={() => close('plan', plan.id)}>
        <PlanText plan={plan} />
      </Toast>
    )
  }
  if (!isReview) return null
  return (
    <Toast key={review.id} title={t('review.fromCoach')} onClose={() => close('review', review.id)}>
      <ReviewText review={review} />
    </Toast>
  )

  function close(kind: 'review' | 'plan', id: string) {
    dismissNews(kind, id)
    setDismissed({ ...dismissed, [kind]: id })
  }
}

function Toast({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <section
      role="status"
      aria-labelledby="coach-toast"
      className="fixed inset-x-4 top-[calc(var(--spacing-header)+0.75rem)] z-40 mx-auto flex max-h-[60dvh] max-w-lg md:left-auto md:right-6 md:mx-0 md:w-md flex-col gap-3 overflow-y-auto slab bg-panel p-4 motion-safe:animate-card md:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="coach-toast" className="pt-1 text-xl font-bold md:text-2xl">
          {title}
        </h2>
        <button
          type="button"
          aria-label={t('sheet.close')}
          onClick={onClose}
          className="-mt-1 -mr-1 flex size-11 flex-none cursor-pointer items-center justify-center border-3 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      {children}
    </section>
  )
}

function PlanText({ plan: { coachName, isAuthorGone, at, changes } }: { plan: SavedPlan }) {
  const { t } = useTranslation()
  return (
    <>
      <p>
        <strong>{authorName(t, coachName, isAuthorGone)}</strong>, {formatMoment(at, currentLanguage(), 'numeric')}
      </p>
      <ChangeList changes={changes} />
    </>
  )
}

function ReviewText({ review: { coachName, isAuthorGone, at, text, place, changes } }: { review: MyReview }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <p>
        <strong>{authorName(t, coachName, isAuthorGone)}</strong>, {formatMoment(at, currentLanguage())}
        {place && `, ${t(place.mesocycle === null ? 'review.about' : 'review.aboutWeek', { ...place })}`}
      </p>
      {(text || changes.length === 0) && (
        <p className="text-lg whitespace-pre-wrap wrap-anywhere">{text || t('review.allWell')}</p>
      )}
      {changes.length > 0 && <ChangeList changes={changes} />}
    </div>
  )
}

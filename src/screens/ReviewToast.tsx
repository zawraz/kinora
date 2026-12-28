import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { currentLanguage } from '../i18n'
import { formatMoment } from '../lib/dates'
import { authorName } from '../lib/names'
import { dismissedReview, dismissReview } from '../lib/reviewToast'
import { ChangeList } from './ChangeList'

type MyReview = FunctionReturnType<typeof api.reviews.mine>[number]

/**
 * What the client's coach said last, over the page under the header, until the client closes it. It
 * comes back only with the coach's next review.
 */
export function ReviewToast() {
  const { t } = useTranslation()
  const [newest] = useQuery(api.reviews.mine) ?? []
  const [dismissed, setDismissed] = useState(dismissedReview)
  if (!newest || newest.id === dismissed) return null

  return (
    <section
      role="status"
      aria-labelledby="review-toast"
      className="fixed inset-x-4 top-[calc(var(--spacing-header)+0.75rem)] z-40 mx-auto flex max-h-[60dvh] max-w-lg md:left-auto md:right-6 md:mx-0 md:w-md flex-col gap-3 overflow-y-auto slab bg-panel p-4 motion-safe:animate-card md:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="review-toast" className="pt-1 text-xl font-bold md:text-2xl">
          {t('review.fromCoach')}
        </h2>
        <button
          type="button"
          aria-label={t('sheet.close')}
          onClick={() => {
            dismissReview(newest.id)
            setDismissed(newest.id)
          }}
          className="-mt-1 -mr-1 flex size-11 flex-none cursor-pointer items-center justify-center border-3 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <ReviewText review={newest} />
    </section>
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

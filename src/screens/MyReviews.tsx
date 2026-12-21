import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { currentLanguage } from '../i18n'
import { formatMoment } from '../lib/dates'
import { ChangeList } from './ChangeList'

type MyReview = FunctionReturnType<typeof api.reviews.mine>[number]

/** What the client's coach said about their progress: the newest review, and the ones before it to unfold. */
export function MyReviews() {
  const { t } = useTranslation()
  const [newest, ...earlier] = useQuery(api.reviews.mine) ?? []
  if (!newest) return null

  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-panel p-5 md:p-8">
      <h2 className="text-2xl font-bold md:text-3xl">{t('review.fromCoach')}</h2>
      <ReviewText review={newest} />
      {earlier.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center rounded-lg text-lg font-semibold focus-visible:outline-3 focus-visible:outline-action">
            {t('review.earlier', { number: earlier.length })}
          </summary>
          <ul className="flex flex-col gap-5 pt-3">
            {earlier.map((review) => (
              <li key={review.id} className="border-t border-ink/20 pt-4">
                <ReviewText review={review} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function ReviewText({ review: { coachName, at, text, place, changes } }: { review: MyReview }) {
  const { t } = useTranslation()
  return (
    <div className="flex max-w-3xl flex-col gap-2">
      <p>
        <strong>{coachName ?? t('home.noName')}</strong>, {formatMoment(at, currentLanguage())}
        {place && `, ${t(place.mesocycle === null ? 'review.about' : 'review.aboutWeek', { ...place })}`}
      </p>
      {(text || changes.length === 0) && (
        <p className="text-lg whitespace-pre-wrap wrap-anywhere md:text-xl">{text || t('review.allWell')}</p>
      )}
      {changes.length > 0 && <ChangeList changes={changes} />}
    </div>
  )
}

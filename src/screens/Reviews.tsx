import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Message } from '../components/Message'
import { Title } from '../components/Title'
import { Review } from './Review'

/** The reviews waiting for a coach, one after another, oldest first. The rest wait if they leave. */
export function Reviews() {
  const { t } = useTranslation()
  const queue = useQuery(api.reviews.queue)
  if (queue === undefined) return <Message>{t('backend.connecting')}</Message>
  const [first] = queue
  // A finished review leaves the queue, which brings the next one.
  if (first) return <Review key={first.clientId} clientId={first.clientId} onDone={() => {}} />
  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]">
      <Title>{t('review.title')}</Title>
      <p className="rounded-3xl bg-card-c p-6 text-lg md:p-8 md:text-2xl">{t('review.none')}</p>
    </main>
  )
}

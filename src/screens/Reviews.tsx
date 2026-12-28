import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Message } from '../components/Message'
import { Page } from '../components/Page'
import { Title } from '../components/Title'
import { useWhileHere } from '../lib/useWhileHere'
import { Review } from './Review'

/** The reviews waiting for a coach, one after another, oldest first. The rest wait if they leave. */
export function Reviews() {
  const { t } = useTranslation()
  const queue = useQuery(api.reviews.queue)
  // Here, as a finished review leaves the queue, which may bring the next one before the answer comes.
  const showTop = useWhileHere(() => window.scrollTo(0, 0))
  if (queue === undefined) return <Message>{t('backend.connecting')}</Message>
  const [first] = queue
  if (first) return <Review key={first.clientId} clientId={first.clientId} onDone={showTop} />
  return (
    <Page>
      <Title>{t('review.title')}</Title>
      <p className="slab bg-card-c p-6 text-lg md:p-8 md:text-2xl">{t('review.none')}</p>
    </Page>
  )
}

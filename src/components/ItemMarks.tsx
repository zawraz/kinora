import { CircleSlash } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** An exercise that was begun, and is neither done nor skipped yet: a dot that pulses. */
export function InProgress({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      role="img"
      aria-label={t('client.inProgress')}
      className={`relative inline-block size-3.5 flex-none rounded-full border-2 border-ink bg-signal ${className}`}
    >
      <span aria-hidden className="absolute -inset-0.5 rounded-full border-2 border-ink opacity-0 motion-safe:animate-pending" />
    </span>
  )
}

/** An exercise, or the endurance, that the client left out, or the rest of it. */
export function Skipped({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  return <CircleSlash role="img" aria-label={t('client.skipped')} strokeWidth={2.5} className={`inline size-5 flex-none ${className}`} />
}

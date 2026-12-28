import { useTranslation } from 'react-i18next'

/** How many of the cards in a deck are done. */
export function ProgressBar({ label, done, all, className = '' }: { label: string; done: number; all: number; className?: string }) {
  const { t } = useTranslation()
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={all}
      aria-valuenow={done}
      aria-valuetext={t('client.ofAll', { done, all })}
      className={`flex h-3 w-40 overflow-hidden border-2 border-ink bg-white md:h-4 md:w-64 ${className}`}
    >
      <span className="bg-ink motion-safe:transition-[width] motion-safe:duration-(--time-glide) motion-safe:ease-glide" style={{ width: `${(100 * done) / all}%` }} />
    </div>
  )
}

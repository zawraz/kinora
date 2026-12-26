import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Title } from '../../components/Title'
import { formatClock } from '../../lib/endurance'

/** The page of a live timer, as tall as the window. */
export function TimerPage({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex h-[calc(100dvh-theme(--spacing-header)-var(--footer,0px))] w-full max-w-[100rem] flex-none flex-col gap-4 overflow-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:gap-6 md:px-12 md:py-6 short:gap-3 tiny:gap-2 tiny:pt-2 tiny:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-none items-start justify-between gap-4">
        <div className="min-w-0 tiny:max-md:[&_h1]:text-2xl short:md:[&_h1]:text-5xl">
          <Title>{title}</Title>
        </div>
        <Button look="quiet" className="flex-none tiny:max-md:min-h-11" onClick={onBack}>
          {t('client.back')}
        </Button>
      </div>
      {children}
    </main>
  )
}

/** The buttons under the timer's card, side by side. */
export function TimerButtons({ children }: { children: ReactNode }) {
  return <div className="flex flex-none gap-3 flex-wrap *:flex-1 max-md:*:px-3! tiny:max-md:*:min-h-12">{children}</div>
}

/** What is on, how long is left of it, and what comes after. */
export function CountDown({
  facts,
  left,
  seconds,
  under,
  next,
}: {
  /** A line of facts, on top. */
  facts: ReactNode
  /** Whole seconds, out of `seconds`. */
  left: number
  seconds: number
  /** One more fact, under the clock. */
  under?: ReactNode
  next?: ReactNode
}) {
  const { t } = useTranslation()
  const clock = formatClock(left)
  return (
    <>
      <p className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 text-lg font-bold md:text-2xl short:max-md:text-base">{facts}</p>
      <div className="@container my-auto flex flex-none flex-col gap-3 md:gap-6 short:gap-2">
        <span
          role="timer"
          aria-label={t('endurance.timeLeft')}
          // As large as it can be: a longer time has smaller digits.
          style={{ '--fit': `${135 / clock.length}cqw` } as CSSProperties}
          className="self-center text-[min(6rem,var(--fit))] leading-none font-extrabold tabular-nums md:text-[min(10rem,var(--fit))] short:text-[min(5rem,var(--fit))] short:md:text-[min(7rem,var(--fit))]"
        >
          {clock}
        </span>
        <span aria-hidden className="flex h-5 border-3 border-ink bg-white">
          <span className="bg-ink" style={{ width: `${100 - (100 * left) / seconds}%` }} />
        </span>
        {under && <p className="flex justify-center text-xl font-semibold short:text-lg">{under}</p>}
      </div>
      {next && (
        <p className="flex-none border-t-2 border-ink pt-3 md:pt-4 md:text-lg short:pt-2">
          <strong>{t('endurance.nextUp')}</strong> {next}
        </p>
      )}
    </>
  )
}

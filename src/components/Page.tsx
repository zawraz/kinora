import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { goBackOr, HOME } from '../lib/path'
import { Button } from './Button'
import { Title } from './Title'

const USUAL = 'gap-6 p-6 min-[150rem]:max-w-[132rem]'
const COMPACT = 'gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-6'

/**
 * The frame of a screen: how wide it is and the space around and between its blocks. `isCompact` is
 * for a deck of cards to fill in, which needs all the room on a phone.
 */
export function Page({
  isCompact = false,
  className = '',
  children,
}: {
  isCompact?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <main className={`mx-auto flex w-full max-w-[100rem] flex-1 flex-col md:gap-8 md:px-12 ${isCompact ? COMPACT : USUAL} ${className}`}>
      {children}
    </main>
  )
}

/**
 * The top of a screen opened from another one: its title, a line or two under it and "Back". A
 * client's page for their coach has `ClientHeader` instead.
 */
export function PageHeader({
  title,
  text,
  more,
  isCompact = false,
  backTo = HOME,
}: {
  title: string
  text?: ReactNode
  /** A smaller line under `text`. */
  more?: string
  /** The same as the page's: "Back" stays beside the title also on a narrow phone. */
  isCompact?: boolean
  /** Where "Back" goes when the screen was opened by its address. */
  backTo?: string
}) {
  const { t } = useTranslation()
  return (
    <div className={`flex justify-between gap-4 ${isCompact ? 'items-start max-[23rem]:gap-2' : 'flex-wrap items-end'}`}>
      <div className="min-w-0">
        <Title>{title}</Title>
        {text && <p className="pt-1 text-lg md:text-2xl">{text}</p>}
        {more && <p className="text-lg">{more}</p>}
      </div>
      <Button look="quiet" className={isCompact ? 'flex-none max-[23rem]:px-3!' : ''} onClick={() => goBackOr(backTo)}>
        {t('client.back')}
      </Button>
    </div>
  )
}

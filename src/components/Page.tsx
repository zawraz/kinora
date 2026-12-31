import type { ReactNode } from 'react'
import { MOVES } from '../lib/moves'
import { goBackOr, HOME } from '../lib/path'
import { Back } from './Back'
import { Moving } from './Moving'
import { Title } from './Title'

const USUAL = 'gap-6 p-6 min-[150rem]:max-w-[132rem]'
const COMPACT = 'gap-3 px-6 pt-6 pb-[max(0.875rem,env(safe-area-inset-bottom))] tiny:max-md:gap-2 tiny:max-md:pt-2 tiny:max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] md:py-6'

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
    <Moving as="main" only={MOVES} className={`mx-auto flex w-full max-w-[100rem] flex-1 flex-col md:gap-8 md:px-12 ${isCompact ? COMPACT : USUAL} ${className}`}>
      {children}
    </Moving>
  )
}

/**
 * The top of a screen opened from another one: its title, a line or two under it and "Back",
 * which is in the header on a phone. A client's page for their coach has `ClientHeader` instead.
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
  /** The same as the page's: "Back" stays level with the top of the title. */
  isCompact?: boolean
  /** Where "Back" goes when the screen was opened by its address. */
  backTo?: string
}) {
  return (
    <div className={`flex justify-between gap-4 ${isCompact ? 'items-start' : 'flex-wrap items-end'}`}>
      <div className="min-w-0">
        <Title>{title}</Title>
        {text && <p className="pt-1 text-lg md:text-2xl">{text}</p>}
        {more && <p className="text-lg">{more}</p>}
      </div>
      <Back className={isCompact ? 'flex-none' : ''} onBack={() => goBackOr(backTo)} />
    </div>
  )
}

import { createContext, useContext } from 'react'

/** What says by itself that it comes in and leaves with motion, also in a `Page`, a `Sheet` or an `ActionBar`. */
export const MOVES = '[data-moves], :has(> [data-moves])'

/** Tells the `Moving` around to look again. */
export const Announce = createContext(() => {})

/**
 * Call it together with a change of state that replaces the outermost element of a component: the `Moving`
 * around it isn't drawn again by that, and wouldn't notice.
 */
export const useMoves = () => useContext(Announce)

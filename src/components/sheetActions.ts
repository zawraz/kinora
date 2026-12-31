import { createContext } from 'react'

/** The place in a sheet's header right before its cross, once it is there. */
export const SheetActions = createContext<HTMLElement | null>(null)

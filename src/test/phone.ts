import { vi } from 'vitest'

/** Makes the window phone-sized until `vi.unstubAllGlobals()`: jsdom has no `matchMedia`. */
export const setPhone = () =>
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))

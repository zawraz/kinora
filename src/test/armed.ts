import { onTestFinished, vi } from 'vitest'
import { ARMED_AFTER } from '../lib/armed'

const now = performance.now.bind(performance)
let waited = 0

/** Lets enough time pass after the first press of a button for a second one not to be taken for a double press. */
export function waitUntilArmed() {
  waited += ARMED_AFTER
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => now() + waited)
  onTestFinished(() => void spy.mockRestore())
}

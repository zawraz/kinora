import { TEST_KEYS, type TestId, type TestKey } from '../../convex/model/tests'
import { startRun, type Run } from './enduranceTimer'
import type { BuiltInTest } from './tests'

// The timer of a test is the one of an endurance training with a single part. It is kept under a name
// of its own, among the trainings' ones, for whoever is signed in: a coach may time several clients.

const PREFIX = 'test.'

/** Under what `useRun` keeps the timer of a client's test. */
export const testRunId = (clientId: string, test: TestId) => `${PREFIX}${clientId}.${test}`

/** The test that a kept timer is of; null for one of a training. */
export function testOfRun(id: string): { clientId: string; test: TestKey | undefined } | null {
  if (!id.startsWith(PREFIX)) return null
  const [, clientId = '', key] = id.split('.')
  return { clientId, test: TEST_KEYS.find((test) => test === key) }
}

/** A test with a set time, begun now. */
export const startTest = ({ name, level }: Pick<BuiltInTest, 'name' | 'level'>, seconds: number, date: string, now: number): Run =>
  startRun({ planned: [{ role: 'main', level, seconds }], step: 'test', date, name, isSection: false }, now)

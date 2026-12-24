import type { TFunction } from 'i18next'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** What an attempt is about, such as an item's id, and where its failure is said. */
type Attempt = { about: string; at: string; number: number }

/**
 * The failures of a page's changes; use it once per page. `problemOf` says what is wrong when trying
 * again won't help, null for any other error.
 *
 * What has failed so far goes when anything else is begun. A success takes away only a failure of an
 * earlier attempt about the same thing, so one the person hasn't seen yet stays.
 */
export function useFailure(problemOf: (error: unknown, t: TFunction) => string | null) {
  const { t } = useTranslation()
  const [failures, setFailures] = useState<(Attempt & { error: unknown })[]>([])
  const begun = useRef(0)

  /** Runs a change. Its error is kept to be said at `at`; without that it is thrown, for a form that says it itself. */
  const attempt = async ({ about, at }: { about: string; at?: string }, change: () => Promise<unknown>) => {
    const number = ++begun.current
    setFailures([])
    try {
      await change()
      setFailures((all) => all.filter((each) => each.about !== about || each.number > number))
    } catch (error) {
      if (at === undefined) throw error
      if (problemOf(error, t) === null) console.error('Saving failed:', error)
      setFailures((all) => [...all, { about, at, number, error }])
    }
  }

  /** What to say at `at`: the last failure there, if any. */
  const failureAt = (at: string) => {
    const last = failures.findLast((each) => each.at === at)
    return last ? (problemOf(last.error, t) ?? t('client.failed')) : null
  }

  return { attempt, failureAt }
}

export type Failures = ReturnType<typeof useFailure>

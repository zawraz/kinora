import { useState } from 'react'
import { areSameFields, type TestFields } from '../../convex/model/ownTests'
import { fieldsOf, isTestChanged, withChanges } from './tests'

/**
 * What a form changes in a test that others may change meanwhile. What wasn't touched follows them.
 * Saving over such a change is refused once, so that the coach checks it first.
 */
export function useTestChanges(
  /** As it is now. */
  test: TestFields,
) {
  const now = fieldsOf(test)
  const [changes, setChanges] = useState<Partial<TestFields>>({})
  // As it was when the form opened, or when the coach was last told to check it.
  const [seen, setSeen] = useState(now)
  const fields = { ...now, ...changes }
  return {
    fields,
    /** Whether it was changed elsewhere, which the coach has to be told. */
    isChanged: !areSameFields(now, seen),
    change: (next: TestFields) => setChanges(withChanges(changes, fields, next)),
    send: async (update: (change: { fields: TestFields; seen: TestFields }) => Promise<unknown>) => {
      try {
        await update({ fields, seen })
      } catch (error) {
        if (isTestChanged(error)) setSeen(now)
        throw error
      }
    },
  }
}

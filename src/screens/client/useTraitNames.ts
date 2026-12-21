import { useTranslation } from 'react-i18next'
import type { Filter } from '../../lib/library'

/** Names the values an exercise can be found by, such as "Barbell" for its equipment. */
export function useTraitNames() {
  const { t } = useTranslation()
  // Each filter has its own set of values, which the types can't follow through a loop.
  return (filter: Filter, value: string) =>
    t((filter === 'muscle' ? `bodyParts.${value}` : `library.values.${filter}.${value}`) as 'bodyParts.abs')
}

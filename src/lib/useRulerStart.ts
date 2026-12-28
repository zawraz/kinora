import { useState } from 'react'

/**
 * The number on a ruler that starts at what is saved, and follows it when it changes elsewhere, until
 * the person touches the ruler. Give `ruler` to the `Ruler`, which takes the new number
 * in each `round`. `set` is what the person set here before, when the ruler comes back: it counts as
 * touched, also when it is null, for a field they emptied. When the `unit` it is shown in changes, the
 * ruler takes the number it has again, to show it in the new one.
 */
export function useRulerStart(saved: number | null, set?: number | null, unit?: string) {
  const [{ start, round }, setStart] = useState({ start: set === undefined ? saved : set, round: 0 })
  const [value, setValue] = useState(start)
  const [isTouched, setIsTouched] = useState(set !== undefined)
  const [shownUnit, setShownUnit] = useState(unit)
  if (unit !== shownUnit) {
    setShownUnit(unit)
    setStart({ start: value, round: round + 1 })
  } else if (saved !== start && !isTouched) {
    setStart({ start: saved, round: round + 1 })
    setValue(saved)
  }
  return { value, isTouched, ruler: { start, round, onChange: setValue, onTouch: () => setIsTouched(true) } }
}

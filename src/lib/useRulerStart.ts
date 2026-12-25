import { useState } from 'react'

/**
 * The number on a ruler that starts at what is saved, and follows it when it changes elsewhere, until
 * the person touches the ruler. Give `ruler` to the `Ruler`, which takes the new number
 * in each `round`. `set` is what the person set here before, when the ruler comes back: it counts as
 * touched, also when it is null, for a field they emptied.
 */
export function useRulerStart(saved: number | null, set?: number | null) {
  const [{ start, round }, setStart] = useState({ start: set === undefined ? saved : set, round: 0 })
  const [value, setValue] = useState(start)
  const [isTouched, setIsTouched] = useState(set !== undefined)
  if (saved !== start && !isTouched) {
    setStart({ start: saved, round: round + 1 })
    setValue(saved)
  }
  return { value, isTouched, ruler: { start, round, onChange: setValue, onTouch: () => setIsTouched(true) } }
}

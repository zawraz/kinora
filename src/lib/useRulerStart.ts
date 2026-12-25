import { useState } from 'react'

/**
 * The number on a ruler that starts at what is saved, and follows it when it changes elsewhere, until
 * the person touches the ruler. Give `ruler` to the `Ruler`, which takes the new number
 * in each `round`.
 */
export function useRulerStart(saved: number | null) {
  const [{ start, round }, setStart] = useState({ start: saved, round: 0 })
  const [value, setValue] = useState(saved)
  const [isTouched, setIsTouched] = useState(false)
  if (saved !== start && !isTouched) {
    setStart({ start: saved, round: round + 1 })
    setValue(saved)
  }
  return { value, isTouched, ruler: { start, round, onChange: setValue, onTouch: () => setIsTouched(true) } }
}

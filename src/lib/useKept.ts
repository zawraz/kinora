import { useState } from 'react'

/** The last answer of a query, kept while the next one loads, so that the screen doesn't blink. */
export function useKept<T>(value: T | undefined): T | undefined {
  const [kept, setKept] = useState(value)
  if (value !== undefined && value !== kept) setKept(value)
  return value === undefined ? kept : value
}

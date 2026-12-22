/* What the coach asked for, read for the numbers to start from. */

/** The lowest and the highest number the coach gave; the same one twice when they gave a single value. */
export type Range = { min: number; max: number }

const rangeOf = (numbers: number[]): Range | undefined =>
  numbers.length > 0 ? { min: Math.min(...numbers), max: Math.max(...numbers) } : undefined

/**
 * The coach's weights, such as 60 to 70 in "60–70" or −30 to −20 in "−30 to −20"; none when they gave
 * none. A dash right after a number is a range, not a minus.
 */
export const weightRange = (weight = '') => {
  const ranges = weight.replace(/(\d)\s*-/g, '$1 – ').replaceAll('−', '-')
  return rangeOf(ranges.match(/-?\d+(?:[.,]\d+)?/g)?.map((each) => Number(each.replace(',', '.'))) ?? [])
}

/** The coach's aim, such as 6 to 10 in "6–10"; none when they left it empty. */
export const aimRange = (target: string) => rangeOf(target.match(/\d+/g)?.map(Number) ?? [])

/**
 * Where the first set of an exercise starts: at what was done last time when the coach's range has
 * it, otherwise at the range's minimum. A single value is a range of its own, so it always wins.
 */
export const startFrom = (range: Range | undefined, last: number | undefined) => {
  if (!range) return last
  return last !== undefined && last >= range.min && last <= range.max ? last : range.min
}

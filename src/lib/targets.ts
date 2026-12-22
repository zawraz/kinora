/* What the coach asked for, read for the numbers to start from. */

/**
 * The lowest weight the coach gave, such as 60 in "60–70" or −30 in "−30 to −20"; none when they gave
 * none. A dash right after a number is a range, not a minus.
 */
export const lowestWeight = (weight = '') => {
  const ranges = weight.replace(/(\d)\s*-/g, '$1 – ').replaceAll('−', '-')
  const numbers = ranges.match(/-?\d+(?:[.,]\d+)?/g)?.map((each) => Number(each.replace(',', '.'))) ?? []
  return numbers.length > 0 ? Math.min(...numbers) : undefined
}

/** The lowest number in the coach's aim, such as 6 in "6–10"; none when they left it empty. */
export const lowestAim = (target: string) => {
  const numbers = target.match(/\d+/g)?.map(Number) ?? []
  return numbers.length > 0 ? Math.min(...numbers) : undefined
}

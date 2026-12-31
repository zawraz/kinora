/** What sets the names apart: "A" and "B" for "Training A" and "Training B", "Lower" and "Upper" for "Lower body" and "Upper body". */
export function shortNames(names: string[]): string[] {
  let words = names.map((name) => name.trim().split(/\s+/))
  const isShared = (at: number) => words.length > 1 && words.every((each) => each.length > 1 && each.at(at) === words[0]!.at(at))
  while (isShared(0)) words = words.map((each) => each.slice(1))
  while (isShared(-1)) words = words.map((each) => each.slice(0, -1))
  return words.map((each) => each.join(' '))
}

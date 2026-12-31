/** The items of a list, without those that are still fading out of it (`Moving`). */
export const itemsOf = (list: Element | null) =>
  ([...(list?.children ?? [])] as HTMLElement[]).filter((item) => !item.hasAttribute('data-leaving'))

import { expect, it } from 'vitest'

const sources = import.meta.glob(['./**/*.tsx', '!./**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })

it('plays an animation only for those who didn’t ask for less motion', () => {
  const all = Object.entries(sources).flatMap(([path, source]) =>
    [...(source as string).matchAll(/[\w:-]*\banimate-[a-z]+/g)].map(([name]) => ({ path, name })),
  )
  expect(all.length).toBeGreaterThan(5)
  expect(all.filter(({ name }) => !name.startsWith('motion-safe:'))).toEqual([])
})

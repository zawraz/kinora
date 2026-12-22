import { expect, it } from 'vitest'

// Vite fast-refreshes a .tsx file only when it exports nothing but React components; anything else,
// such as a helper, a hook or a constant, reloads the whole page instead. Types don't count.
const sources = import.meta.glob(['./**/*.tsx', '!./**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })

/** Every export of a source that isn't a component or a type. */
const otherExports = (source: string) =>
  [...source.matchAll(/^export\s+(?!type\b|interface\b)(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|enum)\s+(\w+)/gm)]
    .map((match) => match[1]!)
    .filter((name) => !/^[A-Z][a-z]/.test(name) || /^[A-Z0-9_]+$/.test(name))
    .concat([...source.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap((match) => match[1]!.split(',').map((each) => each.trim())))

it('finds the sources it checks', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(20)
})

it('exports only components from .tsx files, so that each fast-refreshes', () => {
  const found = Object.entries(sources).flatMap(([path, source]) =>
    otherExports(source as string).map((name) => `${path}: ${name}`),
  )
  expect(found).toEqual([])
})

it('tells a component from anything else', () => {
  expect(
    otherExports(
      [
        'export function Card() {}',
        'export const Deck = () => null',
        'export type Kind = string',
        'export function useThing() {}',
        'export const LIMIT = 3',
        'export const levelOf = () => 0',
        'export { helper }',
      ].join('\n'),
    ),
  ).toEqual(['useThing', 'LIMIT', 'levelOf', 'helper'])
})

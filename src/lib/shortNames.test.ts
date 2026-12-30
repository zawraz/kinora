import { expect, it } from 'vitest'
import { shortNames } from './shortNames'

it.each([
  [['Trening A', 'Trening B'], ['A', 'B']],
  [['Lower body', 'Upper body'], ['Lower', 'Upper']],
  [['Trening A', 'Bieg'], ['Trening A', 'Bieg']],
  // Something is left of each, also when they are the same.
  [['Trening', 'Trening'], ['Trening', 'Trening']],
  [['Trening A', 'Trening A'], ['A', 'A']],
  [['Trening', 'Trening B'], ['Trening', 'Trening B']],
  [['Trening A'], ['Trening A']],
  [[], []],
])('makes %j into %j', (names, short) => expect(shortNames(names)).toEqual(short))

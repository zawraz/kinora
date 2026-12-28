import { describe, expect, it } from 'vitest'
import { fieldsFrom, searchLibrary, type LibraryExercise } from './library'

const exercise = (name: string, fields: Partial<LibraryExercise> = {}) =>
  ({
    id: name,
    name,
    primary: ['chest'],
    secondary: ['triceps'],
    equipment: 'barbell',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    category: 'strength',
    ...fields,
  }) as LibraryExercise

const LIBRARY = [
  exercise('Barbell Bench Press - Medium Grip'),
  exercise('Dumbbell Bench Press', { equipment: 'dumbbell' }),
  exercise('Plank', { primary: ['abs'], secondary: [], equipment: 'body only', force: 'static' }),
  exercise('Tate Press', { primary: ['triceps'], secondary: ['chest'], equipment: 'dumbbell', mechanic: 'isolation' }),
]
const names = (search: Parameters<typeof searchLibrary>[1]) => searchLibrary(LIBRARY, search).map(({ name }) => name)

describe('searching the library', () => {
  it('finds names by the beginnings of words, in any order and case', () => {
    expect(names({ text: '' })).toHaveLength(4)
    expect(names({ text: 'press BAR' })).toEqual(['Barbell Bench Press - Medium Grip'])
    expect(names({ text: 'ench' })).toEqual([])
  })

  it('needs every filter to fit', () => {
    expect(names({ text: '', equipment: 'dumbbell' })).toEqual(['Dumbbell Bench Press', 'Tate Press'])
    expect(names({ text: 'press', equipment: 'dumbbell', mechanic: 'compound' })).toEqual(['Dumbbell Bench Press'])
    expect(names({ text: '', force: 'static', level: undefined })).toEqual(['Plank'])
  })

  it('puts exercises that mainly work the muscle first', () => {
    expect(names({ text: '', muscle: 'triceps' })).toEqual([
      'Tate Press',
      'Barbell Bench Press - Medium Grip',
      'Dumbbell Bench Press',
    ])
  })
})

it('counts a picked exercise in seconds when it is a hold', () => {
  expect(fieldsFrom(LIBRARY[0]!)).toEqual({
    libraryId: LIBRARY[0]!.id,
    name: 'Barbell Bench Press - Medium Grip',
    bodyParts: ['chest', 'triceps'],
    sets: 3,
    measure: 'reps',
    target: '',
    weight: '',
    note: '',
  })
  expect(fieldsFrom(LIBRARY[2]!)).toMatchObject({ measure: 'seconds' })
})

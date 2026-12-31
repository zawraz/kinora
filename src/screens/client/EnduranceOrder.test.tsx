import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Training } from '../../lib/progress'
import { drag, layOut } from '../../test/drag'
import { t } from '../../test/t'
import { TrainingCard } from './TrainingCard'

const backend = vi.hoisted(() => ({ mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: () => undefined,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const exercise = (id: string, name: string) => ({
  id, name, sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [], results: [], done: null, hasComments: false, hasNewRecording: false,
})
const training = (fields: object = {}) =>
  ({
    id: 't1', name: 'Trening A', color: 'b', decision: null, hasComments: false,
    exercises: [exercise('e1', 'RDL'), exercise('e2', 'Dipy')],
    endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1200 }], done: null, last: null },
    ...fields,
  }) as unknown as Training
const onOpen = vi.fn()
const card = (fields?: object, viewer: 'coach' | 'client' = 'coach') => (
  <TrainingCard training={training(fields)} viewer={viewer} step="1" isPrepared={false} onOpen={onOpen} onEndurance={() => {}} />
)
const rows = () => within(screen.getByRole('list')).getAllByRole('listitem')
const order = () => rows().map((row) => ['RDL', 'Dipy', t('endurance.short')].find((name) => row.textContent!.includes(name)))
const grip = (name: string) => screen.getByRole('button', { name: t('client.moveExercise', { name }) })
const BIEG = () => t('endurance.short')

beforeEach(() => {
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it.each(['coach', 'client'] as const)('puts the endurance in its place among the exercises, with a grip, for the %s', (viewer) => {
  const { rerender } = render(card({}, viewer))
  expect(order()).toEqual(['RDL', 'Dipy', BIEG()])
  rerender(card({ enduranceAt: 0 }, viewer))
  expect(order()).toEqual([BIEG(), 'RDL', 'Dipy'])
  expect(grip(BIEG())).toBeInTheDocument()
})

it('moves it with the pointer, at once', async () => {
  render(card())
  layOut(rows())
  const letGo = await drag(grip(BIEG()), 0, -80)
  await letGo()
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:reorder', { id: 't1', order: ['e1', 'endurance', 'e2'] })
  expect(order()).toEqual(['RDL', BIEG(), 'Dipy'])
})

it('goes back when moving it fails', async () => {
  let refuse = () => {}
  backend.mutate.mockReturnValueOnce(new Promise((_, reject) => (refuse = () => reject(new Error('offline')))))
  render(card())
  layOut(rows())
  await (await drag(grip('RDL'), 0, 160))()
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:reorder', { id: 't1', order: ['e2', 'endurance', 'e1'] })
  expect(order()).toEqual(['Dipy', BIEG(), 'RDL'])
  await act(async () => refuse())
  expect(order()).toEqual(['RDL', 'Dipy', BIEG()])
  expect(screen.getByRole('alert')).toBeInTheDocument()
})

it('has no grip when it is alone, or in a training that is on its way out', () => {
  const { rerender } = render(card({ exercises: [] }))
  expect(order()).toEqual([BIEG()])
  expect(screen.queryByRole('button', { name: t('client.moveExercise', { name: BIEG() }) })).not.toBeInTheDocument()
  rerender(card({ mark: 'removed' }))
  expect(screen.queryByRole('button', { name: t('client.moveExercise', { name: BIEG() }) })).not.toBeInTheDocument()
  // Nor can it be opened.
  expect(within(screen.getByRole('region', { name: BIEG() })).queryByRole('button')).not.toBeInTheDocument()
})

it('opens its sheet for the coach, by its card or to add it, and nothing for the client', async () => {
  const { rerender } = render(card())
  await userEvent.click(within(screen.getByRole('region', { name: BIEG() })).getByRole('button'))
  expect(onOpen).toHaveBeenLastCalledWith({ kind: 'endurance', id: 't1' })
  onOpen.mockClear()
  rerender(card({ endurance: undefined }))
  await userEvent.click(screen.getByRole('button', { name: t('endurance.addSection') }))
  expect(onOpen).toHaveBeenLastCalledWith({ kind: 'endurance', id: 't1' })
  rerender(card({}, 'client'))
  expect(within(screen.getByRole('region', { name: BIEG() })).queryByRole('button')).not.toBeInTheDocument()
})

it('lets an exercise that has gone leave from its own place, before endurance at the end', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  const faded: Animation[] = []
  Element.prototype.animate = (frames) => {
    const animation = { cancel: () => {}, onfinish: null, oncancel: null } as unknown as Animation
    if ((frames as Keyframe[])[1]?.opacity === 0) faded.push(animation)
    return animation
  }
  try {
    const gone = { ...exercise('e2', 'Dipy'), mark: 'removed' }
    const { rerender } = render(card({ exercises: [exercise('e1', 'RDL'), gone] }))
    layOut(rows())
    const dipy = rows()[1]!
    rerender(card({ exercises: [exercise('e1', 'RDL')] }))
    await act(async () => {})
    // Out of the list for everyone, but still seen where it was: second of three.
    expect(order()).toEqual(['RDL', BIEG()])
    expect(dipy).toBeInTheDocument()
    expect(dipy).toHaveStyle({ position: 'absolute', top: '80px' })
    expect(faded).toHaveLength(1)
    act(() => faded[0]!.onfinish!({} as AnimationPlaybackEvent))
    expect(dipy).not.toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(Element.prototype, 'animate')
  }
})

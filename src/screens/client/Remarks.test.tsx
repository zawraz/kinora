import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { setLanguage } from '../../i18n'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { ClientRemarks, Remarks } from './Remarks'
import { HEADER } from '../../test/header'

const backend = vi.hoisted(() => ({
  about: undefined as unknown,
  current: [] as unknown[],
  settled: [] as unknown[],
  plan: undefined as unknown,
  status: 'Exhausted',
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    return name === 'comments:remarksOf' ? backend.about : backend.plan
  },
  usePaginatedQuery: (query: FunctionReference<'query'>, args: unknown) =>
    args === 'skip'
      ? { results: [], status: 'LoadingFirstPage', loadMore: backend.loadMore }
      : {
          results: getFunctionName(query) === 'comments:current' ? backend.current : backend.settled,
          status: backend.status,
          loadMore: backend.loadMore,
        },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const PLAN = {
  trainings: [
    { id: 't1', name: 'Trening A', exercises: [{ id: 'e1', name: 'RDL' }] },
    { id: 't2', name: 'Trening B', exercises: [{ id: 'e2', name: 'Wyciskanie' }, { id: 'e3', name: 'Wiosłowanie' }] },
  ],
}
const remark = (id: string, fields: object = {}) => ({
  id, text: `Uwaga ${id}`, authorName: 'Marek Lis', isMine: false, at: 0, training: null, exercise: null, isNew: false, canWrite: true, replies: [], ...fields,
})
const REPLY = { id: 'r1', text: 'Mniej kg', authorName: 'Ola', isMine: false, at: 0 }
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const item = (text: string) => within(screen.getByText(text).closest('li')!)
const asCoach = () => render(<ClientRemarks clientId="u2" />)
const asClient = () => render(<Remarks clientId={'u2' as Id<'users'>} />)

beforeEach(() => {
  backend.about = { name: 'Marek Lis', firstName: 'Marek', current: 5, settled: 11 }
  backend.current = ['1', '2', '3', '4', '5'].map((id) => remark(id))
  backend.settled = []
  backend.plan = PLAN
  backend.status = 'Exhausted'
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await setLanguage('pl')
})

describe('for the coach', () => {
  it('has what is new in yellow, and says what each is about', async () => {
    backend.current = [
      remark('1', { isNew: true, training: 'Trening B', exercise: 'Wyciskanie' }),
      remark('2', { training: 'Trening A', replies: [{ ...REPLY, isMine: true }] }),
      remark('3'),
    ]
    asCoach()
    expect(screen.getByRole('heading', { level: 1, name: 'Marek Lis' })).toBeInTheDocument()
    expect(item('Uwaga 1').getByText('Trening B, Wyciskanie')).toBeInTheDocument()
    expect(item('Uwaga 1').getByText(t('remarks.new'))).toBeInTheDocument()
    expect(screen.getByText('Uwaga 1').parentElement).toHaveClass('bg-signal')
    expect(item('Uwaga 2').getByText('Trening A')).toBeInTheDocument()
    expect(item('Uwaga 2').queryByRole('button', { name: t('remarks.markRead') })).not.toBeInTheDocument()
    expect(item('Uwaga 3').getByText(t('remarks.kinds.general'))).toBeInTheDocument()
    expect(screen.getByText(t('remarks.noteCoach', { name: 'Marek' }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('comments.add') })).not.toBeInTheDocument()

    await userEvent.click(button(t('remarks.markRead')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:markRead', { id: '1' })
    await userEvent.click(item('Uwaga 3').getByRole('button', { name: t('comments.reply') }))
    await userEvent.type(screen.getByLabelText(t('comments.yourReply')), 'Dobrze')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:reply', { to: '3', text: 'Dobrze' })
    await userEvent.click(item('Uwaga 3').getByRole('button', { name: t('remarks.settle') }))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:settle', { id: '3' })
    await waitFor(() => expect(screen.getByText(t('remarks.wasSettled'))).toHaveAttribute('role', 'status'))
  })

  it('can only be settled once what they are about has left the plan', () => {
    backend.current = [remark('1', { training: 'Trening A', canWrite: false, replies: [{ ...REPLY, isMine: true }] })]
    asCoach()
    expect(item('Uwaga 1').getAllByRole('button').map(({ textContent }) => textContent)).toEqual([t('remarks.settle')])
  })

  it('says when the person is not their client', () => {
    backend.about = null
    asCoach()
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })
})

describe('on a phone', () => {
  it('starts with the three newest, for both, and says how many are left', async () => {
    setPhone()
    for (const show of [asCoach, asClient]) {
      show()
      expect(screen.getAllByText(/^Uwaga \d$/).map(({ textContent }) => textContent)).toEqual(['Uwaga 1', 'Uwaga 2', 'Uwaga 3'])
      await userEvent.click(button('Pokaż więcej (2)'))
      expect(screen.getAllByText(/^Uwaga \d$/)).toHaveLength(5)
      expect(screen.getByText('Uwaga 4').closest('li')).toHaveFocus()
      expect(screen.queryByRole('button', { name: /^Pokaż więcej/ })).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('opens the form in place of its button, and folds it after cancelling and sending', async () => {
    setPhone()
    asClient()
    expect(screen.queryByLabelText(t('remarks.yours'))).not.toBeInTheDocument()
    await userEvent.click(button(t('comments.add')))
    expect(screen.queryByRole('button', { name: t('comments.add') })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: t('comments.add') })).toHaveFocus()
    await userEvent.type(screen.getByLabelText(t('remarks.yours')), 'Nie')
    await userEvent.click(button(t('client.cancel')))
    expect(button(t('comments.add'))).toHaveFocus()

    await userEvent.click(button(t('comments.add')))
    expect(screen.getByLabelText(t('remarks.yours'))).toHaveValue('')
    await userEvent.type(screen.getByLabelText(t('remarks.yours')), 'Wyjazd')
    await userEvent.click(button(t('remarks.send')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('comments:create', { text: 'Wyjazd' })
    expect(button(t('comments.add'))).toHaveFocus()
    expect(screen.getByText(t('remarks.sent'))).toHaveAttribute('role', 'status')
  })
})

describe('for the client', () => {
  it('shows all at once on a computer, with the form open, to change and settle', async () => {
    backend.current = [remark('1', { isMine: true, isNew: true, replies: [REPLY] }), remark('2', { isMine: true, canWrite: false }), remark('3'), remark('4')]
    asClient()
    expect(screen.getAllByText(/^Uwaga \d$/)).toHaveLength(4)
    expect(screen.getByLabelText(t('remarks.yours'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('client.cancel') })).not.toBeInTheDocument()
    // New is for the coach to know.
    expect(screen.queryByText(t('remarks.new'))).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('comments.reply') })).not.toBeInTheDocument()
    expect(item('Uwaga 2').queryByRole('button', { name: t('comments.change') })).not.toBeInTheDocument()
    await userEvent.click(item('Uwaga 2').getByRole('button', { name: t('remarks.settle') }))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:settle', { id: '2' })
    await userEvent.click(button(t('comments.change')))
    await userEvent.type(screen.getAllByLabelText(t('remarks.yours')).at(-1)!, '!')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:update', { id: '1', text: 'Uwaga 1!' })
  })

  it('writes about a training or an exercise of the plan', async () => {
    asClient()
    const send = async (text: string) => {
      await userEvent.type(screen.getByLabelText(t('remarks.yours')), text)
      await userEvent.click(button(t('remarks.send')))
    }
    await userEvent.click(button(t('remarks.kinds.training')))
    await send('A')
    // Nothing is sent before a training is chosen.
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByLabelText(t('remarks.training')), 'Trening A')
    await userEvent.click(button(t('remarks.send')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:create', { text: 'A', trainingId: 't1' })
    // The form is as new.
    expect(button(t('remarks.kinds.general'))).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(button(t('remarks.kinds.exercise')))
    await userEvent.selectOptions(screen.getByLabelText(t('remarks.training')), 'Trening B')
    await userEvent.selectOptions(screen.getByLabelText(t('remarks.exercise')), 'Wiosłowanie')
    await send('B')
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:create', { text: 'B', trainingId: 't2', exerciseId: 'e3' })
  })

  it('keeps the text when it could not be sent', async () => {
    backend.mutate.mockRejectedValue(new Error('offline'))
    asClient()
    await userEvent.type(screen.getByLabelText(t('remarks.yours')), 'Wyjazd')
    await userEvent.click(button(t('remarks.send')))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(screen.getByLabelText(t('remarks.yours'))).toHaveValue('Wyjazd')
  })
})

it('has the settled ones on the same page, without settling them again, and loads the older ones', async () => {
  backend.settled = [remark('9')]
  backend.status = 'CanLoadMore'
  const { rerender } = asCoach()
  await userEvent.click(button('Załatwione: 11'))
  expect(button('Załatwione: 11')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Uwaga 9')).toBeInTheDocument()
  expect(screen.queryByText('Uwaga 1')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: t('remarks.settle') })).not.toBeInTheDocument()
  await userEvent.click(button('Pokaż więcej (10)'))
  expect(backend.loadMore).toHaveBeenCalledExactlyOnceWith(10)
  // The button goes with the last ones, and the focus to the first of them.
  backend.settled = [remark('9'), remark('8'), remark('7')]
  backend.status = 'Exhausted'
  rerender(<ClientRemarks clientId="u2" />)
  expect(screen.getByText('Uwaga 8').closest('li')).toHaveFocus()
})

it('reaches all current ones on a computer too, and has a plus where the counting stopped', async () => {
  backend.about = { name: 'Marek', firstName: 'Marek', current: 201, settled: 201 }
  backend.status = 'CanLoadMore'
  asClient()
  expect(button('Aktualne: 200+')).toBeInTheDocument()
  expect(button('Załatwione: 200+')).toBeInTheDocument()
  await userEvent.click(button('Pokaż więcej (195+)'))
  expect(backend.loadMore).toHaveBeenCalledExactlyOnceWith(50)
})

it('has no plus on a number at the limit of the counting', () => {
  backend.about = { name: 'Marek', firstName: 'Marek', current: 200, settled: 200 }
  asClient()
  expect(button('Aktualne: 200')).toBeInTheDocument()
  expect(button('Załatwione: 200')).toBeInTheDocument()
})

it('says when there are none, in English too', async () => {
  backend.current = []
  backend.about = { name: 'Marek', firstName: 'Marek', current: 0, settled: 0 }
  await setLanguage('en')
  asClient()
  expect(screen.getByText('There are no current messages.')).toBeInTheDocument()
  await userEvent.click(button('Settled: 0'))
  expect(screen.getByText('No message has been settled yet.')).toBeInTheDocument()
})

it('makes a settled one current again, for the coach and the client', async () => {
  backend.settled = [remark('9', { training: 'Trening A', canWrite: false }), remark('8')]
  for (const show of [asCoach, asClient]) {
    show()
    expect(screen.queryByRole('button', { name: t('remarks.makeCurrent') })).not.toBeInTheDocument()
    await userEvent.click(button('Załatwione: 11'))
    await userEvent.click(item('Uwaga 9').getByRole('button', { name: t('remarks.makeCurrent') }))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:makeCurrent', { id: '9' })
    await waitFor(() => expect(screen.getByText(t('remarks.isCurrentAgain'))).toHaveAttribute('role', 'status'))
    cleanup()
  }
})

it('does not make a settled one current from under one’s own reply', async () => {
  backend.settled = [remark('9')]
  asCoach()
  await userEvent.click(button('Załatwione: 11'))
  await userEvent.click(button(t('comments.reply')))
  expect(screen.queryByRole('button', { name: t('remarks.makeCurrent') })).not.toBeInTheDocument()
})

describe('while something is being written', () => {
  const reply = () => screen.getByLabelText(t('comments.yourReply'))
  const openReply = async (text: string) => {
    await userEvent.click(item(text).getByRole('button', { name: t('comments.reply') }))
    await userEvent.type(reply(), 'Mniej')
  }

  it('closes the form of a deleted reply also when the list is there before the answer', async () => {
    backend.current = [remark('1', { replies: [{ ...REPLY, isMine: true }] })]
    const { rerender } = asCoach()
    await userEvent.click(button(t('comments.change')))
    await userEvent.click(button(t('comments.remove')))
    let answer = () => {}
    backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
    await userEvent.click(button(t('comments.remove')))
    backend.current = [remark('1')]
    rerender(<ClientRemarks clientId="u2" />)
    await act(async () => answer())
    // Not while something is being written in it.
    expect(button(t('remarks.settle'))).toBeInTheDocument()
  })

  it('keeps a remark on a phone that newer ones push out of the first three', async () => {
    setPhone()
    const { rerender } = asCoach()
    await openReply('Uwaga 3')
    backend.current = [remark('0'), ...backend.current]
    backend.about = { name: 'Marek Lis', firstName: 'Marek', current: 6, settled: 11 }
    rerender(<ClientRemarks clientId="u2" />)
    expect(screen.getAllByText(/^Uwaga \d$/).map(({ textContent }) => textContent)).toEqual(['Uwaga 0', 'Uwaga 1', 'Uwaga 2', 'Uwaga 3'])
    expect(reply()).toHaveValue('Mniej')
    await userEvent.click(button('Pokaż więcej (2)'))
    expect(screen.getByText('Uwaga 4').closest('li')).toHaveFocus()
    expect(reply()).toHaveValue('Mniej')
    await userEvent.click(button(t('client.cancel')))
    expect(screen.getAllByText(/^Uwaga \d$/)).toHaveLength(6)
  })

  it('keeps the client’s change when they send a new remark above it', async () => {
    setPhone()
    backend.current = ['1', '2', '3'].map((id) => remark(id, { isMine: true }))
    const { rerender } = asClient()
    await userEvent.click(item('Uwaga 3').getByRole('button', { name: t('comments.change') }))
    await userEvent.type(screen.getByLabelText(t('remarks.yours')), '!')
    backend.current = [remark('0', { isMine: true }), ...backend.current]
    rerender(<Remarks clientId={'u2' as Id<'users'>} />)
    expect(screen.getByLabelText(t('remarks.yours'))).toHaveValue('Uwaga 3!')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:update', { id: '3', text: 'Uwaga 3!' })
    expect(screen.queryByText('Uwaga 3')).not.toBeInTheDocument()
  })

  it('keeps a remark in its place that the other one has settled, until the reply is sent', async () => {
    backend.current = ['1', '2', '3'].map((id, index) => remark(id, { at: 10 - index }))
    const { rerender } = asCoach()
    await openReply('Uwaga 2')
    // Nor can it be settled from under one's own reply.
    expect(item('Uwaga 2').queryByRole('button', { name: t('remarks.settle') })).not.toBeInTheDocument()
    expect(item('Uwaga 1').getByRole('button', { name: t('remarks.settle') })).toBeInTheDocument()
    backend.current = backend.current.filter((each) => (each as { id: string }).id !== '2')
    rerender(<ClientRemarks clientId="u2" />)
    expect(screen.getAllByText(/^Uwaga \d$/).map(({ textContent }) => textContent)).toEqual(['Uwaga 1', 'Uwaga 2', 'Uwaga 3'])
    await userEvent.type(reply(), ' kg')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:reply', { to: '2', text: 'Mniej kg' })
    expect(screen.queryByText('Uwaga 2')).not.toBeInTheDocument()
  })

  it('keeps the only remark, settled meanwhile, with the coach’s own reply being changed', async () => {
    backend.current = [remark('1', { replies: [{ ...REPLY, isMine: true }] })]
    const { rerender } = asCoach()
    await userEvent.click(button(t('comments.change')))
    await userEvent.type(reply(), '!')
    expect(screen.queryByRole('button', { name: t('remarks.settle') })).not.toBeInTheDocument()
    backend.current = []
    rerender(<ClientRemarks clientId="u2" />)
    expect(reply()).toHaveValue('Mniej kg!')
    expect(screen.queryByText(t('remarks.noCurrent'))).not.toBeInTheDocument()
    await userEvent.click(button(t('client.cancel')))
    expect(screen.getByText(t('remarks.noCurrent'))).toBeInTheDocument()
  })

  it('keeps the text while the settled ones are looked at', async () => {
    backend.settled = [remark('9')]
    asCoach()
    await openReply('Uwaga 1')
    await userEvent.click(button(/^Załatwione/))
    expect(screen.getByText('Uwaga 9')).toBeVisible()
    expect(reply()).not.toBeVisible()
    await userEvent.click(button(/^Aktualne/))
    expect(reply()).toBeVisible()
    expect(reply()).toHaveValue('Mniej')
  })
})

describe('the focus after settling', () => {
  /** Settles a remark as Convex does: the promise is done first, and only then the remark leaves the list. */
  const settle = async (id: string) => {
    const { rerender } = asCoach()
    await userEvent.click(item(`Uwaga ${id}`).getByRole('button', { name: t('remarks.settle') }))
    await act(async () => {})
    backend.current = backend.current.filter((each) => (each as { id: string }).id !== id)
    rerender(<ClientRemarks clientId="u2" />)
  }

  it('goes to the remark that takes its place, or the last one', async () => {
    await settle('2')
    expect(screen.getByText('Uwaga 3').closest('li')).toHaveFocus()
    cleanup()
    await settle('5')
    expect(screen.getByText('Uwaga 4').closest('li')).toHaveFocus()
  })

  it('stays on the list when it was the only one, and where someone has moved it', async () => {
    backend.current = [remark('1')]
    await settle('1')
    expect(document.body).not.toHaveFocus()
    expect(document.activeElement).toHaveTextContent(t('remarks.noCurrent'))
    cleanup()

    backend.current = [remark('1'), remark('2')]
    const { rerender } = asCoach()
    await userEvent.click(item('Uwaga 1').getByRole('button', { name: t('remarks.settle') }))
    act(() => button(t('client.back')).focus())
    backend.current = [remark('2')]
    rerender(<ClientRemarks clientId="u2" />)
    expect(button(t('client.back'))).toHaveFocus()
  })
})

it('can’t send a remark about a training while the plan is loading or empty', async () => {
  for (const plan of [undefined, { trainings: [] }]) {
    backend.plan = plan
    asClient()
    expect(button(t('remarks.send'))).toBeEnabled()
    await userEvent.click(button(t('remarks.kinds.exercise')))
    expect(button(t('remarks.send'))).toBeDisabled()
    await userEvent.click(button(t('remarks.kinds.general')))
    expect(button(t('remarks.send'))).toBeEnabled()
    cleanup()
  }
})

it('has the replies of a coach who has deleted their account as a former one’s', () => {
  backend.current = [remark('1', { isMine: true, replies: [{ ...REPLY, authorName: null, isAuthorGone: true }] })]
  asClient()
  expect(item('Uwaga 1').getByText('Były trener')).toBeInTheDocument()
})

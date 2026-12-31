import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../test/t'
import { NewComments } from './Comments'

const backend = vi.hoisted(() => ({ fresh: [] as unknown[], mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: () => backend.fresh,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const show = () => render(<NewComments clientId="u2" />)
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  backend.fresh = []
  backend.mutate.mockReset().mockResolvedValue(null)
})

describe('the new comments in a review', () => {
  it('lists the new ones first, to answer or mark as read', async () => {
    const COMMENT = { text: 'Boli kolano', authorName: 'Marek', at: 0, training: 'Trening A', exercise: 'RDL', canReply: true }
    backend.fresh = [
      { ...COMMENT, id: 'c1' },
      { ...COMMENT, id: 'c2', text: 'Super', exercise: null, canReply: false },
    ]
    show()
    expect(screen.getByText('Trening A, RDL')).toBeInTheDocument()
    await userEvent.click(button(t('comments.reply')))
    await userEvent.type(screen.getByLabelText(t('comments.yourReply')), 'Zmniejsz ciężar')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:reply', { to: 'c1', text: 'Zmniejsz ciężar' })
    await userEvent.click(screen.getAllByRole('button', { name: t('comments.markRead') })[1]!)
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:markRead', { id: 'c2' })
  })

  describe('that are new', () => {
    const fresh = (id: string, at: number) => ({
      id, text: `Komentarz ${id}`, authorName: 'Marek', at, training: 'Trening A', exercise: null, canReply: true,
    })
    const texts = () => screen.getAllByText(/^Komentarz \d$/).map(({ textContent }) => textContent)
    const item = (text: string) => within(screen.getByText(text).closest('li')!)
    const reply = () => screen.getByLabelText(t('comments.yourReply'))
    /** The page once a comment is no longer new, whoever did that. */
    const without = (id: string, { rerender }: ReturnType<typeof show>) => {
      backend.fresh = backend.fresh.filter((each) => (each as { id: string }).id !== id)
      rerender(<NewComments clientId="u2" />)
    }
    beforeEach(() => {
      backend.fresh = [fresh('1', 1), fresh('2', 2), fresh('3', 3)]
    })

    it('keep a half-typed reply in its place when the client settles the comment, until it is sent', async () => {
      const page = show()
      await userEvent.click(item('Komentarz 2').getByRole('button', { name: t('comments.reply') }))
      await userEvent.type(reply(), 'Mniej')
      // Nor can it be marked as read from under one's own reply.
      expect(item('Komentarz 2').queryByRole('button', { name: t('comments.markRead') })).not.toBeInTheDocument()
      expect(item('Komentarz 1').getByRole('button', { name: t('comments.markRead') })).toBeInTheDocument()
      without('2', page)
      expect(texts()).toEqual(['Komentarz 1', 'Komentarz 2', 'Komentarz 3'])
      expect(reply()).toHaveValue('Mniej')
      await userEvent.type(reply(), ' kg')
      await userEvent.click(button(t('client.save')))
      expect(backend.mutate).toHaveBeenLastCalledWith('comments:reply', { to: '2', text: 'Mniej kg' })
      expect(texts()).toEqual(['Komentarz 1', 'Komentarz 3'])
      expect(screen.getByText('Komentarz 3').closest('li')).toHaveFocus()
    })

    it('keep the reply to the only one too, until it is cancelled', async () => {
      backend.fresh = [fresh('1', 1)]
      const page = show()
      await userEvent.click(button(t('comments.reply')))
      await userEvent.type(reply(), 'Mniej')
      without('1', page)
      expect(reply()).toHaveValue('Mniej')
      await userEvent.click(button(t('client.cancel')))
      expect(screen.queryByText('Komentarz 1')).not.toBeInTheDocument()
    })

    it('hand the focus on once one marked as read is gone', async () => {
      const page = show()
      const read = async (id: string) => {
        await userEvent.click(item(`Komentarz ${id}`).getByRole('button', { name: t('comments.markRead') }))
        await act(async () => {})
        without(id, page)
      }
      await read('1')
      expect(screen.getByText('Komentarz 2').closest('li')).toHaveFocus()
      await read('3')
      expect(screen.getByText('Komentarz 2').closest('li')).toHaveFocus()
      await read('2')
      expect(screen.getByText(t('comments.noneNew'))).toHaveFocus()
    })
  })

  describe('while a reply is being saved', () => {
    const fresh = (id: string) => ({ id, text: `Komentarz ${id}`, authorName: 'Marek', at: 0, training: 'Trening A', exercise: null, canReply: true })
    const text = () => screen.getByLabelText<HTMLTextAreaElement>(t('comments.yourReply'))
    const replyTo = (id: string) => userEvent.click(within(screen.getByText(`Komentarz ${id}`).closest('li')!).getByRole('button', { name: t('comments.reply') }))
    it('to a reply leaves the one written since alone', async () => {
      backend.fresh = [fresh('1'), fresh('2')]
      show()
      await replyTo('1')
      await userEvent.type(text(), 'A')
      let answer = () => {}
      backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
      await userEvent.click(button(t('client.save')))
      // What would be typed now would be lost.
      expect(text()).toHaveAttribute('readonly')
      await userEvent.click(button(t('client.cancel')))
      await replyTo('2')
      await userEvent.type(text(), 'B')
      await act(async () => answer())
      expect(text()).toHaveValue('B')
    })
  })
})

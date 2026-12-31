import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '../test/t'
import { Sheet } from './Sheet'

afterEach(() => {
  delete (Element.prototype as { animate?: unknown }).animate
  vi.unstubAllGlobals()
})

it('fades to its info with the curve all fades share', () => {
  const animate = vi.fn((..._: unknown[]) => ({ cancel: () => {} }))
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
  render(
    <Sheet title="Przysiad" info={{ label: 'Jak wykonać', content: 'Stań prosto.' }} onClose={() => {}}>
      Serie
    </Sheet>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Jak wykonać' }))
  // `--time-fade` and `--ease-fade` in index.css.
  expect(animate).toHaveBeenCalledWith({ opacity: 0 }, expect.objectContaining({ duration: 140, easing: 'ease' }))
})

/** A browser that plays animations, for someone who wants them or not. Returns how to end them. */
function withMotion(wants = true) {
  // What the test before left, as its animations never ended.
  document.querySelectorAll('[data-leaving]').forEach((each) => each.remove())
  const played: Animation[] = []
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('no-preference') === wants }))
  Element.prototype.animate = () => {
    const animation = { cancel: () => {}, onfinish: null, oncancel: null } as unknown as Animation
    played.push(animation)
    return animation
  }
  return () => act(() => played.splice(0).forEach((each) => each.onfinish?.({} as AnimationPlaybackEvent)))
}
const sheet = (title: string) => (
  <Sheet key={title} title={title} onClose={() => {}}>
    <input aria-label={title} defaultValue="" />
  </Sheet>
)
const leaving = () => document.querySelectorAll('[data-leaving]')

it('fades out as it closes, together with the dark behind it, out of reach', async () => {
  const finish = withMotion()
  const { rerender } = render(sheet('Przysiad'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '80 kg' } })
  rerender(<></>)
  await act(async () => {})
  expect(document.querySelector('dialog')).toBeNull()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(leaving()).toHaveLength(1)
  const dark = leaving()[0]!
  expect(dark).toHaveClass('bg-ink/50')
  expect(dark).toHaveAttribute('aria-hidden', 'true')
  // As it was, with what was typed.
  expect(dark.querySelector('input')).toHaveValue('80 kg')
  finish()
  expect(leaving()).toHaveLength(0)
})

it('leaves the dark to a sheet that opens in its place', async () => {
  withMotion()
  const { rerender } = render(sheet('Przysiad'))
  rerender(sheet('Wykrok'))
  await act(async () => {})
  expect(leaving()).toHaveLength(1)
  expect(leaving()[0]).not.toHaveClass('bg-ink/50')
  expect(screen.getByRole('dialog', { name: 'Wykrok' })).toBeInTheDocument()
})

it('fades over the sheet that is still open under it', async () => {
  withMotion()
  const { rerender } = render([sheet('Przysiad'), sheet('Usuń')])
  rerender([sheet('Przysiad')])
  await act(async () => {})
  expect(leaving()[0]!.parentElement).toBe(screen.getByRole('dialog', { name: 'Przysiad' }))
  expect(leaving()[0]).toHaveClass('bg-ink/50')
})

it('is gone at once for someone who wants no motion', async () => {
  withMotion(false)
  const { rerender } = render(sheet('Przysiad'))
  rerender(<></>)
  await act(async () => {})
  expect(leaving()).toHaveLength(0)
})

it('keeps its header above what scrolls, with a line under it only then', () => {
  render(sheet('Przysiad'))
  const dialog = screen.getByRole('dialog')
  const header = screen.getByRole('heading', { name: 'Przysiad' }).closest('header')!
  expect(header).toHaveClass('sticky', 'top-0', 'border-transparent')
  expect(header).toContainElement(screen.getByRole('button', { name: t('sheet.close') }))
  dialog.scrollTop = 40
  fireEvent.scroll(dialog)
  expect(header).toHaveClass('border-ink')
  dialog.scrollTop = 0
  fireEvent.scroll(dialog)
  expect(header).not.toHaveClass('border-ink')
})

import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Moon } from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Ruler } from './Ruler'

const SCALE = { step: 0.5, gap: 24, labelEvery: 1, longEvery: 1, min: 0, max: 16 }
const show = (start?: number) => {
  const onChange = vi.fn()
  render(<Ruler name="sleep" label="Sen" icon={Moon} unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={7} onChange={onChange} />)
  return onChange
}

it('starts empty without a number, until it is moved', async () => {
  const onChange = show()
  expect(screen.getByLabelText('Sen')).toHaveValue(null)
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '–')
  expect(onChange).toHaveBeenLastCalledWith(null)
  screen.getByRole('slider').focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByLabelText('Sen')).toHaveValue(7.5)
  expect(onChange).toHaveBeenLastCalledWith(7.5)
})

it('takes the number it rests at with a tap, Enter or Space only where it is asked to', async () => {
  const onChange = show()
  await userEvent.click(screen.getByRole('slider'))
  await userEvent.keyboard('{Enter} ')
  expect(screen.getByLabelText('Sen')).toHaveValue(null)
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it.each([
  ['a flick too quick to be drawn takes the number it was dragged to', 48, 6],
  ['a tap that slips a little takes the number it rests at', 2, 7],
])('%s', (_, by, expected) => {
  const onChange = vi.fn()
  render(<Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={undefined} rest={7} isSetInPlace onChange={onChange} />)
  const send = (type: string, clientX: number) =>
    screen.getByRole('slider').dispatchEvent(new MouseEvent(type, { bubbles: true, clientX }))
  // Together, so that nothing is rendered in between.
  act(() => {
    send('pointerdown', 100)
    send('pointermove', 100 + by)
    send('pointerup', 100 + by)
  })
  expect(screen.getByLabelText('Sen')).toHaveValue(expected)
  expect(onChange).toHaveBeenLastCalledWith(expected)
})

it('tells its first number, and none when it is out of reach or gone', () => {
  const onChange = show(6.5)
  expect(onChange).toHaveBeenLastCalledWith(6.5)
  const change = (value: string) => fireEvent.change(screen.getByLabelText('Sen'), { target: { value } })
  change('20')
  expect(onChange).toHaveBeenLastCalledWith(null)
  change('8')
  expect(onChange).toHaveBeenLastCalledWith(8)
  change('')
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it('is emptied with one button, which is there only while it has a number', async () => {
  const onChange = show(6.5)
  await userEvent.click(screen.getByRole('button', { name: 'Wyczyść: Sen' }))
  expect(screen.getByLabelText('Sen')).toHaveValue(null)
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  // Not to the field, which would open a phone's keyboard.
  expect(screen.getByRole('slider')).toHaveFocus()
})

it('stays where it was when it is emptied, and goes on from there', async () => {
  show(3)
  await userEvent.click(screen.getByRole('button', { name: 'Wyczyść: Sen' }))
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '3')
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '–')
  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByLabelText('Sen')).toHaveValue(3.5)
  expect(screen.getByRole('button', { name: 'Wyczyść: Sen' })).toBeInTheDocument()
})

it('stops a form after it is emptied where a number is needed', async () => {
  show(3)
  await userEvent.click(screen.getByRole('button', { name: 'Wyczyść: Sen' }))
  expect(screen.getByLabelText('Sen')).toBeInvalid()
})

it('takes nothing finer than its precision, when it has one', () => {
  const scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, min: 20, max: 500 }
  render(<Ruler name="weight" label="Waga" unit="kg" rulerLabel="Miarka" scale={scale} precision={0.1} start={82.4} rest={70} />)
  const field = screen.getByLabelText<HTMLInputElement>('Waga')
  expect(field).toBeValid()
  fireEvent.change(field, { target: { value: '82.45' } })
  expect(field).toBeInvalid()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) fireEvent.keyDown(screen.getByRole('slider'), { key })
  expect(field).toHaveValue(82.5)
  expect(field).toBeValid()
})

it('takes a new number in the next round without beginning again, so the focus stays', () => {
  const onChange = vi.fn()
  const onTouch = vi.fn()
  const ruler = (start: number | undefined, round?: number) => (
    <Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={start ?? 7} round={round} onChange={onChange} onTouch={onTouch} />
  )
  const { rerender } = render(ruler(6.5, 0))
  const field = screen.getByLabelText('Sen')
  for (const element of [field, screen.getByRole('slider')]) {
    element.focus()
    rerender(ruler(8, 1))
    expect(field).toHaveValue(8)
    expect(onChange).toHaveBeenLastCalledWith(8)
    expect(element).toHaveFocus()
    rerender(ruler(undefined, 2))
    expect(field).toHaveValue(null)
    expect(element).toHaveFocus()
    rerender(ruler(6.5, 0))
  }
  expect(onTouch).not.toHaveBeenCalled()
  // In the same round it is what the person sets.
  fireEvent.change(field, { target: { value: '9' } })
  rerender(ruler(5, 0))
  expect(field).toHaveValue(9)
})

it('goes on from the new number when the round changes under a finger', () => {
  const ruler = (start: number, round: number) => (
    <Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={7} round={round} />
  )
  const { rerender } = render(ruler(6, 0))
  const slider = screen.getByRole('slider')
  fireEvent.pointerDown(slider, { clientX: 100 })
  rerender(ruler(8, 1))
  fireEvent.pointerMove(slider, { clientX: 100 - SCALE.gap })
  expect(screen.getByLabelText('Sen')).toHaveValue(8.5)
})

it('says and moves on from a number finer than 0.01 as it is, when its precision is finer', () => {
  const scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, min: 0.001, max: 100 }
  render(<Ruler name="distance" label="Dystans" unit="km" rulerLabel="Miarka" scale={scale} precision={0.001} start={0.085} rest={1} />)
  const [field, slider] = [screen.getByLabelText('Dystans'), screen.getByRole('slider')]
  expect(slider).toHaveAttribute('aria-valuenow', '0.085')
  expect(slider).toHaveAttribute('aria-valuetext', '0.085')
  fireEvent.change(field, { target: { value: '0.046' } })
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(field).toHaveValue(0.1)
})

it('has the mark of the last time over the needle, and the other marks under it', () => {
  render(<Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={undefined} rest={7} last={7} lastLabel="ostatnio" />)
  const label = screen.getByText('ostatnio')
  const needle = screen.getByRole('slider').querySelector('[data-needle]')!
  const strip = screen.getByRole('slider').querySelector('[data-strip]')!
  // A strip that moves is a layer of its own, so what is in it can't be raised above what comes after.
  expect(strip).not.toContainElement(label)
  expect(strip.compareDocumentPosition(needle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(needle.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // It moves with the strip.
  expect(label.closest<HTMLElement>('[data-strip-over]')!.style.transform).toBe((strip as HTMLElement).style.transform)
})

describe('with buttons that move it', () => {
  const STARTS = { values: [2, 10], label: 'Zacznij od', atText: (value: string) => `puste, miarka na ${value}` }
  const onChange = vi.fn()
  const onTouch = vi.fn()
  const ruler = (starts: typeof STARTS | undefined = STARTS, start?: number, round = 0) => (
    <dialog open>
      <div data-testid="panel">
        <Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={start} round={round} rest={7} starts={starts} onChange={onChange} onTouch={onTouch} />
      </div>
    </dialog>
  )
  const slider = () => screen.getByRole('slider')
  const field = () => screen.getByLabelText('Sen')
  const starts = () => screen.queryByRole('group', { name: 'Zacznij od' })
  const strip = () => slider().querySelector('[data-strip]')!
  beforeEach(() => vi.clearAllMocks())

  it('glides to the tapped one, which enters nothing, and keeps them', async () => {
    render(ruler())
    expect(strip().className).not.toContain('transition')
    await userEvent.click(screen.getByRole('button', { name: '10' }))
    expect(slider()).toHaveAttribute('aria-valuenow', '10')
    expect(slider()).toHaveAttribute('aria-valuetext', 'puste, miarka na 10')
    expect(field()).toHaveValue(null)
    expect(onTouch).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null)
    expect(starts()).toBeInTheDocument()
    // Only for those who want motion, and with every mark there is on the way.
    expect(strip().className).toContain('motion-safe:transition-transform')
    expect(strip().className).not.toMatch(/(^|\s)transition/)
    const marks = [...slider().querySelectorAll('[data-mark]')].map(({ textContent }) => textContent)
    for (const label of ['7', '8', '9', '10']) expect(marks).toContain(label)
    // The next moves follow at once.
    fireEvent.keyDown(slider(), { key: 'ArrowRight' })
    expect(field()).toHaveValue(10.5)
    expect(strip().className).not.toContain('transition')
  })

  it('stops the glide under a finger, which goes on from there', async () => {
    render(ruler())
    await userEvent.click(screen.getByRole('button', { name: '10' }))
    const style = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: `matrix(1, 0, 0, 1, ${(-8 / SCALE.step) * SCALE.gap}, 0)` } as CSSStyleDeclaration)
    fireEvent.pointerDown(slider(), { clientX: 100 })
    style.mockRestore()
    expect(slider()).toHaveAttribute('aria-valuenow', '8')
    expect(strip().className).not.toContain('transition')
    fireEvent.pointerMove(slider(), { clientX: 100 - SCALE.gap })
    expect(field()).toHaveValue(8.5)
  })

  it('takes the tapped one in place of a number that is set, and goes on from there', () => {
    render(ruler(STARTS, 3))
    fireEvent.click(screen.getByRole('button', { name: '10' }))
    expect(field()).toHaveValue(10)
    expect(onTouch).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenLastCalledWith(10)
    expect(strip().className).toContain('motion-safe:transition-transform')
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' })
    expect(field()).toHaveValue(9.5)
    expect(starts()).toBeInTheDocument()
  })
})

describe('with steps that grow', () => {
  const scale = { step: 5, gap: 12, labelEvery: 30, longEvery: 30, further: [{ from: 120, step: 15, gap: 12, labelEvery: 60, longEvery: 60 }], min: 5, max: 3600 }
  const show = (start: number) => render(<Ruler name="time" label="Czas" unit="s" rulerLabel="Miarka" scale={scale} start={start} rest={30} isWhole />)

  it('is dragged past where they change, and back', () => {
    show(110)
    const slider = screen.getByRole('slider')
    fireEvent.pointerDown(slider, { clientX: 200 })
    // Two marks of 5 seconds, then two of 15.
    fireEvent.pointerMove(slider, { clientX: 200 - 4 * 12 })
    expect(screen.getByLabelText('Czas')).toHaveValue(150)
    fireEvent.pointerMove(slider, { clientX: 200 + 12 })
    expect(screen.getByLabelText('Czas')).toHaveValue(105)
  })

  it('shows what is typed between them as it is', () => {
    show(137)
    expect(screen.getByLabelText('Czas')).toHaveValue(137)
    expect(screen.getByLabelText('Czas')).toBeValid()
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '137')
    const marks = [...screen.getByRole('slider').querySelectorAll('[data-mark]')].map(({ textContent }) => textContent).filter(Boolean)
    expect(marks).toEqual(expect.arrayContaining(['60', '90', '120', '180', '240']))
    expect(marks).not.toContain('150')
  })
})

it.each([
  ['6320', 'calc(4ch + 2px)'],
  ['12.5', 'calc(3.5ch + 2px)'],
  ['12345678901', 'calc(8ch + 2px)'],
])('has room for all of %s, up to a limit', (value, room) => {
  show()
  fireEvent.change(screen.getByLabelText('Sen'), { target: { value } })
  expect(screen.getByLabelText('Sen').style.minWidth).toBe(room)
})

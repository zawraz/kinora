import { act, cleanup, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Sheet } from '../components/Sheet'
import { goTo } from './path'
import { whenQuiet } from './reload'
import { draftsBy, hasUnsaved, useUnsaved } from './unsaved'

const backend = vi.hoisted(() => ({ inflightMutations: 0, inflightActions: 0 }))
vi.mock('./convex', () => ({ convex: { connectionState: () => backend } }))

/** Stands for any form of a page. */
function Form({ isUnsaved }: { isUnsaved: boolean }) {
  useUnsaved(isUnsaved)
  return null
}

const reload = vi.fn()
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 1)))
const show = async (state: 'visible' | 'hidden') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
  await settled()
}
const open = async (path: string) => {
  act(() => goTo(path))
  await settled()
}

beforeEach(async () => {
  window.history.replaceState(null, '', '/')
  await show('visible')
  backend.inflightMutations = 0
  reload.mockReset()
})

describe('a new version of the app', () => {
  it('is loaded at once when there is nothing to lose', () => {
    whenQuiet(reload)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for a form with something unsaved, and comes with the next screen once', async () => {
    const { rerender } = render(<Form isUnsaved />)
    whenQuiet(reload)
    await open('/goals')
    await show('hidden')
    await show('visible')
    expect(reload).not.toHaveBeenCalled()
    rerender(<Form isUnsaved={false} />)
    await settled()
    // Not while someone is looking at the screen.
    expect(reload).not.toHaveBeenCalled()
    await open('/')
    expect(reload).toHaveBeenCalledOnce()
    await open('/goals')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('comes once the form is gone and the page is hidden', async () => {
    render(<Form isUnsaved />)
    whenQuiet(reload)
    cleanup()
    await settled()
    expect(reload).not.toHaveBeenCalled()
    await show('hidden')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('comes to a hidden page as soon as what was being saved there is', async () => {
    const { rerender } = render(<Form isUnsaved />)
    whenQuiet(reload)
    await show('hidden')
    rerender(<Form isUnsaved={false} />)
    await settled()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for an open sheet', async () => {
    render(<Sheet title="A" onClose={() => {}}>B</Sheet>)
    whenQuiet(reload)
    await show('hidden')
    await open('/goals')
    expect(reload).not.toHaveBeenCalled()
    cleanup()
    await open('/')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for what is on its way to the server', async () => {
    backend.inflightMutations = 1
    whenQuiet(reload)
    await open('/goals')
    expect(reload).not.toHaveBeenCalled()
    backend.inflightMutations = 0
    await open('/')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for the end of a training, where a set may be half entered, and of a timer', async () => {
    window.history.replaceState(null, '', '/trainings/t1')
    whenQuiet(reload)
    await show('hidden')
    await show('visible')
    await open('/trainings/t1/timer')
    await open('/tests/talk/timer')
    expect(reload).not.toHaveBeenCalled()
    await open('/')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for a draft kept by a screen that is closed, until it is saved', async () => {
    const drafts = draftsBy<string, string>((text) => text !== '')
    drafts.set('a', 'X')
    whenQuiet(reload)
    await open('/goals')
    expect(reload).not.toHaveBeenCalled()
    drafts.set('b', '')
    drafts.delete('a')
    expect(hasUnsaved()).toBe(false)
    await open('/')
    expect(reload).toHaveBeenCalledOnce()
  })
})

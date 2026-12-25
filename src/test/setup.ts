import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import i18n from '../i18n'

// Every test starts in Polish with empty storage.
beforeEach(async () => {
  await i18n.changeLanguage('pl')
  localStorage.clear()
})
afterEach(() => cleanup())

// Nor does jsdom scroll the page.
window.scrollTo = () => {}

// jsdom has no modal dialogs yet: these open and close them, without the backdrop. As in a browser,
// closing returns the focus to where it was, if that can still have it.
const focusedBefore = new WeakMap<HTMLDialogElement, Element | null>()
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  focusedBefore.set(this, document.activeElement)
  this.open = true
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  if (!this.open) return
  this.open = false
  const before = focusedBefore.get(this)
  if (before instanceof HTMLElement) before.focus()
}

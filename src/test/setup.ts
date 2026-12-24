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

// jsdom has no modal dialogs yet: these open and close them, without the backdrop or the focus.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false
}

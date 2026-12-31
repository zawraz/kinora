import { motion, moves } from './motion'

/**
 * Call it as a sheet closes. The browser's dialog is gone at once, so what was in it fades out in a plain
 * box instead, together with the dark behind it: out of reach, and in nobody's way.
 */
export function fadeSheet(dialog: HTMLDialogElement) {
  if (!moves()) return
  const { left, top, width, height } = dialog.getBoundingClientRect()
  const { scrollTop } = dialog
  const others = new Set(document.querySelectorAll('dialog[open]'))
  others.delete(dialog)
  // React empties what other parts of the sheet put their buttons in; the rest it leaves alone.
  const slots = [...dialog.querySelectorAll('[data-slot]')].map((slot) => [slot, slot.cloneNode(true)] as const)
  // Once React has taken the dialog off the page.
  queueMicrotask(() => {
    if (dialog.isConnected) return
    slots.forEach(([slot, copy]) => slot.replaceWith(copy))
    const open = [...document.querySelectorAll('dialog[open]')]
    const dark = document.createElement('div')
    dark.setAttribute('data-leaving', '')
    dark.setAttribute('aria-hidden', 'true')
    dark.inert = true
    // One that has opened in its place has brought the dark with it.
    dark.className = `fixed inset-0 z-50 ${open.every((each) => others.has(each)) ? 'bg-ink/50' : ''}`
    const sheet = document.createElement('div')
    sheet.className = dialog.className
    Object.assign(sheet.style, {
      position: 'absolute',
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
    })
    sheet.append(...dialog.childNodes)
    dark.append(sheet)
    // Over the sheet that is under it, if any: the page is behind that one.
    const under = open.filter((each) => others.has(each)).at(-1) ?? document.body
    under.append(dark)
    sheet.scrollTop = scrollTop
    const { fade, easeFade } = motion()
    dark.animate([{}, { opacity: 0 }], { duration: fade, easing: easeFade, fill: 'forwards' }).onfinish = () => dark.remove()
  })
}

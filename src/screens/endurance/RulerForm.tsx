import type { ReactNode, RefObject } from 'react'

/**
 * Around rulers whose buttons are elsewhere. They ask `form.current?.reportValidity()` first, with which
 * the browser says what is wrong with a typed number. Enter only ends the typing: it saves nothing.
 */
export function RulerForm({ form, className, children }: { form: RefObject<HTMLFormElement | null>; className?: string; children: ReactNode }) {
  return (
    <form ref={form} className={className} onSubmit={(event) => event.preventDefault()}>
      {children}
    </form>
  )
}

import type { ComponentProps } from 'react'

const LOOKS = {
  dark: 'bg-ink text-white',
  action: 'bg-action text-white',
  quiet: 'bg-quiet text-ink',
}

export function Button({ look = 'dark', className = '', ...props }: ComponentProps<'button'> & { look?: keyof typeof LOOKS }) {
  return (
    <button
      type="button"
      className={`min-h-14 cursor-pointer rounded-2xl px-6 text-lg disabled:opacity-60 md:min-h-16 md:text-xl font-semibold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action ${LOOKS[look]} ${className}`}
      {...props}
    />
  )
}

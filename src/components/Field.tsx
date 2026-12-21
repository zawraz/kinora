import { useId, type ComponentProps } from 'react'

export const INPUT =
  'min-h-14 w-full min-w-0 rounded-2xl border-2 border-field bg-white px-4 text-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action md:text-xl'

/** A text box under its name. */
export function Field({ label, className = '', ...props }: { label: string } & ComponentProps<'input'>) {
  const id = useId()
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="font-semibold md:text-xl">
        {label}
      </label>
      <input id={id} className={INPUT} {...props} />
    </div>
  )
}

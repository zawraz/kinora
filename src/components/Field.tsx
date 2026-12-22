import { useId, type ComponentProps } from 'react'
import { INPUT } from './classes'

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

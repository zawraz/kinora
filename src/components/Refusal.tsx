/** Says in a yellow box what the app won't do, or what is over. It is read out as soon as it shows. */
export function Refusal({ children }: { children: string }) {
  return (
    <p role="alert" className="border-2 border-ink bg-signal px-4 py-3 text-lg font-semibold">
      {children}
    </p>
  )
}

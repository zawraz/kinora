/* Class lists the components share. */

/** Buttons in the bar: smaller than the page's own, so the bar takes little of a phone's screen. */
export const BAR_BUTTON = 'min-h-12! px-4! py-2 text-base! md:min-h-14! md:text-lg!'

/** A text box's own look, for the inputs that aren't a `Field`. */
export const INPUT =
  'min-h-14 w-full min-w-0 rounded-2xl border-3 border-field bg-white px-4 text-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action md:text-xl'

/** Adds something at the end of a list. */
export const ADD_BUTTON =
  'min-h-12 cursor-pointer rounded-2xl border-3 border-dashed border-ink px-3 text-lg max-[24rem]:px-1 max-[24rem]:text-base font-semibold wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** A small button with only an icon, on a card. */
export const ICON_BUTTON =
  'flex w-12 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** How many things wait somewhere, beside its name or on its icon. */
export const COUNT =
  'flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-signal px-1.5 text-sm font-bold text-ink ring-2 ring-ink'

/** The top of a plan; on a phone a line separates it from the tabs of the trainings. */
export const PLAN_HEADER = 'flex items-center justify-between gap-4 max-md:border-b-2 max-md:border-ink max-md:pb-3 md:items-start'

/** What comes and goes by its classes alone, `hidden opacity-0`, fades both ways. */
export const FADE =
  'motion-safe:transition-[opacity,display] motion-safe:transition-discrete motion-safe:duration-(--time-fade) motion-safe:ease-fade motion-safe:starting:opacity-0'

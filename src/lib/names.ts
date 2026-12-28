import type { TFunction } from 'i18next'

/** What to call whoever wrote something a client has. Only a coach can be gone while their words stay. */
export const authorName = (t: TFunction, name: string | null, isGone: boolean | undefined): string =>
  name ?? t(isGone ? 'account.formerCoach' : 'home.noName')

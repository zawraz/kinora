import { useSyncExternalStore } from 'react'

const CHANGED = 'kinora:path'

/** Tells when another screen is opened. Returns what stops it. */
export const onScreenChange = (onChange: () => void) => {
  window.addEventListener('popstate', onChange)
  window.addEventListener(CHANGED, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(CHANGED, onChange)
  }
}

/** The address of the current screen; the browser's back button changes it too. */
export const usePath = () => useSyncExternalStore(onScreenChange, () => window.location.pathname)

/** Marks the screens opened from another one, so that there is something to go back to. */
type Entry = { hasPrevious?: boolean; draft?: unknown } | null

/**
 * Opens another screen from its top, however far the one before was scrolled; the browser's back
 * button returns to the place it was at. `replace` leaves the current one out of the browser's history.
 */
export function goTo(path: string, { replace = false } = {}): void {
  if (path !== window.location.pathname) {
    if (replace) window.history.replaceState(window.history.state, '', path)
    else window.history.pushState({ hasPrevious: true } satisfies Entry, '', path)
    window.dispatchEvent(new Event(CHANGED))
  }
  // Not returned: newer browsers give a promise here, which an effect would take for its cleanup.
  window.scrollTo(0, 0)
}

/** Returns to the screen this one was opened from, or to `path` when it was opened by its address. */
export function goBackOr(path: string): void {
  if ((window.history.state as Entry)?.hasPrevious) window.history.back()
  else goTo(path, { replace: true })
}

/**
 * Keeps what is filled in on this screen with its place in the browser's history, before another one
 * is opened from it, so that going back finds it. Null forgets it.
 */
export function keepDraft(draft: unknown): void {
  window.history.replaceState({ ...(window.history.state as Entry), draft } satisfies Entry, '')
}

/** What was kept here, if anything. */
export const keptDraft = <T>(): T | null => ((window.history.state as Entry)?.draft as T | null | undefined) ?? null

/** The same, or home. */
export const goBack = () => goBackOr(HOME)

// Each address besides HOME needs a rewrite to index.html in netlify.toml.
export const HOME = '/'
export const INVITE = '/invite'
export const SETTINGS = '/settings'
export const PLANS = '/plans'
/** The coach's own notes. */
export const NOTES = '/notes'
/** Where the reviews were, one after another. Each now opens from its client, so this leads to the clients. */
export const REVIEWS = '/reviews'
/** The client's own weekly report, and all they have sent. */
export const REPORT = '/report'
export const EARLIER_REPORTS = '/report/earlier'
/** All the client's own messages, current and settled. */
export const REMARKS = '/remarks'
/** The client's own goals, current and reached. */
export const GOALS = '/goals'
/** The client's visits their coaches made public. */
export const VISITS = '/visits'
/** The client's own body map. */
export const BODY = '/body'
/** The client's own weight, and their other measurements. */
export const MEASUREMENTS = '/measurements'
/** The client's own tests and their results. */
export const TESTS = '/tests'
/** The timer of a test, below the address of someone's tests. */
export const testTimerPath = (tests: string, test: string) => `${tests}/${test}/timer`
/** Where the max lifts are entered one by one, below the address of someone's tests. */
export const newMaxesPath = (tests: string) => `${tests}/max`
/** The coach's form for a test of their own, below the address of a client's tests. */
export const newTestPath = (tests: string) => `${tests}/new`
/** The same form for one they have. */
export const ownTestPath = (tests: string, id: string) => `${tests}/own/${id}`
/** The test that form is for; null on any other screen. */
export const openedOwnTest = (path: string): string | null => /\/tests\/own\/([^/]+)$/.exec(path)?.[1] ?? null
/** The test whose timer an address below someone's tests opens; null on any other screen. */
export const timedTest = (path: string): string | null => /\/tests\/([^/]+)\/timer$/.exec(path)?.[1] ?? null
/** After the address of a body map, the client's own or for their coach: its points instead of the sets. */
/** What the body map can show, by the end of its address; the sets have none. */
export const BODY_VIEWS = ['sets', 'points', 'layers', 'planes'] as const
export type BodyView = (typeof BODY_VIEWS)[number]
export const bodyPath = (address: string, view: BodyView) => (view === 'sets' ? address : `${address}/${view}`)
/** After the address of the weight, the client's own or for their coach: the other measurements instead. */
export const SIZES = '/sizes'
/** After the same address: the cards for entering those. */
export const MEASURE = '/measure'
const CLIENT = '/clients/'
const JOIN = '/join/'
const TRAINING = '/trainings/'

/**
 * A client's pages, for their coach, by the last part of the address, each with the part of the
 * navigation it belongs to. Another one of Progress or Contact is added here, in `lib/area.ts` and in `App`.
 */
const CLIENT_PAGES = {
  plan: 'plan',
  // About the rounds of the plan, and what comes after them.
  review: 'plan',
  report: 'contact',
  remarks: 'contact',
  goals: 'progress',
  visits: 'contact',
  body: 'progress',
  measurements: 'progress',
  tests: 'progress',
  endurance: 'plan',
} as const satisfies Record<string, 'plan' | 'progress' | 'contact'>
export type ClientPageName = keyof typeof CLIENT_PAGES
export type ClientPart = (typeof CLIENT_PAGES)[ClientPageName]

/** One of a client's pages, for their coach. */
export const clientPath = (id: string, page: ClientPageName = 'plan') => `${CLIENT}${id}/${page}`

/** The old address of a client's comments, which are now among their messages. */
const OLD_COMMENTS = 'comments'

/** The client and the page an address is of; null on any other screen. No page, or an unknown one, is the plan. */
export function openedClient(path: string): { id: string; page: ClientPageName } | null {
  if (!path.startsWith(CLIENT)) return null
  const [id, page = ''] = path.slice(CLIENT.length).split('/')
  if (!id) return null
  if (page === OLD_COMMENTS) return { id, page: 'remarks' }
  return { id, page: Object.hasOwn(CLIENT_PAGES, page) ? (page as ClientPageName) : 'plan' }
}

/**
 * A client's plan with the recordings of an exercise open, for their coach. `step` is the week the
 * exercise is in, when each week of the plan has its own.
 */
export const recordingsPath = (id: string, exerciseId: string, step: string | null) =>
  [clientPath(id, 'plan'), exerciseId, ...(step === null ? [] : [step])].join('/')

/** The exercise whose recordings an address opens, and its week if it says one; null on any other screen. */
export function openedRecordings(path: string): { exerciseId: string; step?: string } | null {
  if (!path.startsWith(CLIENT)) return null
  const [, page, exerciseId, step] = path.slice(CLIENT.length).split('/')
  return page === 'plan' && exerciseId ? { exerciseId, ...(step && { step }) } : null
}

/** The client's home screen with a comment of theirs open, for a notification about an answer (`convex/comments.ts` writes it). */
const COMMENTS = '/comments/'
export const openedComment = (path: string) => (path.startsWith(COMMENTS) && path.slice(COMMENTS.length)) || null

/** What the body map at this address shows. */
export const bodyShown = (path: string): BodyView => BODY_VIEWS.find((view) => path.endsWith(bodyPath(BODY, view))) ?? 'sets'
/** Whether it is the client's own body map, whatever it shows. */
export const isOwnBody = (path: string) => BODY_VIEWS.some((view) => path === bodyPath(BODY, view))

/** What the address of someone's measurements shows. */
export const measurementsShown = (path: string): 'weight' | 'sizes' | 'measure' =>
  path.endsWith(MEASUREMENTS + SIZES) ? 'sizes' : path.endsWith(MEASUREMENTS + MEASURE) ? 'measure' : 'weight'

/** The part of the client's navigation a page belongs to. */
export const partOf = (page: ClientPageName): ClientPart => CLIENT_PAGES[page]

/** A plan the coach is preparing: a template, or one for a client. */
export const planPath = (id: string) => `${PLANS}/${id}`

/** The prepared plan an address shows; null on any other screen. */
export const planId = (path: string) => (path.startsWith(`${PLANS}/`) && path.slice(PLANS.length + 1).split('/')[0]) || null

/** What a new endurance training starts with, and the step of the plan it is in. */
export type EnduranceStart = { step?: string; name?: string; isCopy?: boolean }

/**
 * Where the coach plans endurance in a plan, a client's or a prepared one: a new training, or the
 * endurance of the given one. With `isDone`, how that went.
 */
export function endurancePath(
  of: { clientId: string } | { programId: string },
  { step, name, isCopy }: EnduranceStart,
  training?: { id: string; isDone?: boolean },
): string {
  const plan = 'clientId' in of ? clientPath(of.clientId, 'endurance') : `${planPath(of.programId)}/endurance`
  const asked = new URLSearchParams({ ...(step && { step }), ...(name && { name }), ...(isCopy && { copy: '1' }) })
  return `${[plan, ...(training ? [training.id] : []), ...(training?.isDone ? ['done'] : [])].join('/')}?${asked}`
}

/** What an address made by `endurancePath` is about; null on any other screen. */
export function openedEndurance(path: string): { trainingId: string | null; isDone: boolean } | null {
  const found = /^\/(?:clients|plans)\/[^/]+\/endurance(?:\/([^/]+)(\/done)?)?\/?$/.exec(path)
  return found && { trainingId: found[1] ?? null, isDone: !!found[2] }
}

/** The rest of that address, which `usePath` leaves out. */
export function enduranceStart(search = window.location.search): EnduranceStart {
  const asked = new URLSearchParams(search)
  return { step: asked.get('step') ?? undefined, name: asked.get('name') ?? undefined, isCopy: asked.has('copy') }
}

/** One of the client's own trainings, card by card. */
export const trainingPath = (id: string) => `${TRAINING}${id}`

/** How the endurance of one of them went, in a step of the plan. */
export const trainingDonePath = (id: string, step: string) => `${trainingPath(id)}/done?${new URLSearchParams({ step })}`

/** The training whose cards an address shows; null on any other screen. */
export const trainingId = (path: string) => (path.startsWith(TRAINING) && path.slice(TRAINING.length).split('/')[0]) || null

/** The live timer of its endurance. */
export const timerPath = (id: string) => `${trainingPath(id)}/timer`

/** Whether that address is of the timer. */
export const showsTimer = (path: string) => path.startsWith(TRAINING) && path.endsWith('/timer')

/** Whether that address is of how it went. */
export const showsTrainingDone = (path: string) => path.startsWith(TRAINING) && path.endsWith('/done')

/** The link a coach shares, also as a QR code. */
export const invitationLink = (code: string) => `${window.location.origin}${JOIN}${code}`

/** The code in the address of an invitation; null on any other screen. */
export const invitationCode = (path: string) => (path.startsWith(JOIN) && path.slice(JOIN.length)) || null

const PROGRESS_PAGES = [MEASUREMENTS, BODY, TESTS, GOALS]
const CONTACT_PAGES = [REMARKS, REPORT, VISITS]

/** Which of the client's own three places an address is in; null on a screen in none, such as the settings. */
export function ownPlaceOf(path: string): 'training' | 'progress' | 'contact' | null {
  const isIn = (pages: string[]) => pages.some((page) => path === page || path.startsWith(`${page}/`))
  if (isIn(PROGRESS_PAGES)) return 'progress'
  if (isIn(CONTACT_PAGES)) return 'contact'
  return path === HOME || path.startsWith(TRAINING) || path.startsWith(COMMENTS) ? 'training' : null
}

/** Whether a client is filling something in there, or a timer runs, and needs all the room a phone has. */
export const needsAllRoom = (path: string) =>
  path === REPORT ||
  path.startsWith(TRAINING) ||
  path === MEASUREMENTS + MEASURE ||
  path === newMaxesPath(TESTS) ||
  timedTest(path) !== null

/** The screens the app is entered by, and those one tap from them. They have the logo in the header; any other one has "Back" there on a phone. */
export const isMainScreen = (path: string) =>
  [HOME, PLANS, NOTES, ...PROGRESS_PAGES, MEASUREMENTS + SIZES, REMARKS, EARLIER_REPORTS, VISITS].includes(path) ||
  isOwnBody(path) ||
  openedComment(path) !== null ||
  invitationCode(path) !== null

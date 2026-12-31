import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Pencil } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { changeSince } from '../../../convex/model/tests'
import { AreaHeader } from '../../components/Area'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { ChangeBadge } from '../../components/ChangeBadge'
import { ICON_BUTTON } from '../../components/classes'
import { LevelMark } from '../../components/EnduranceFacts'
import { Message } from '../../components/Message'
import { Moving } from '../../components/Moving'
import { NumberRow, NumberRows } from '../../components/NumberRows'
import { Page } from '../../components/Page'
import { Fact } from '../../components/Quantity'
import { Said } from '../../components/Said'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { leftOf, settle, type Run } from '../../lib/enduranceTimer'
import { itemsOf } from '../../lib/itemsOf'
import { canEnter, type Maxes } from '../../lib/maxes'
import { clientPath, goBack, goTo, newMaxesPath, newTestPath, openedOwnTest, ownTestPath, TESTS, testTimerPath, timedTest, usePath } from '../../lib/path'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { testRunId } from '../../lib/testRuns'
import { builtInTests, changeText, ownTestsOf, quantityName, resultFacts, type Adding, type BuiltInTest, type Test } from '../../lib/tests'
import { useUnsaved } from '../../lib/unsaved'
import { useRun, useRuns } from '../../lib/useRun'
import { useIsNarrow } from '../../lib/useIsPhone'
import { useToday } from '../../lib/useToday'
import { ClientConnecting, ClientHeader } from '../client/ClientHeader'
import { ClientNotFound } from '../client/ClientNotFound'
import { AddTest } from './AddTest'
import { AdjustTest } from './AdjustTest'
import { EarlierResults } from './EarlierResults'
import { EnterMaxes } from './EnterMaxes'
import { FoldingCard, type Fold } from './FoldingCard'
import { MaxLiftsCard } from './MaxLifts'
import { NewResult } from './NewResult'
import { CARD_BUTTON } from './cardButton'
import { ChangeOwnTest, OwnTestForm } from './OwnTestForm'
import { TestTimer } from './TestTimer'

type OpenedSheet = 'new' | 'earlier' | 'adjust'
type Latest = FunctionReturnType<typeof api.tests.latest>[number]

/** What only the coach does with a client's tests: adds and adjusts them, and takes them off. */
type Coaching = {
  /** The client's whole name, as the coach calls them. */
  name: string | null
  firstName: string | null
  /** What is being added, while the sheet for it is open. */
  adding: Adding | null
  onAdding: (adding: Adding | null) => void
}

/** A client's tests for their coach, who can enter results too, and give the client tests of the coach's own. */
export function ClientTests({ clientId, userId }: { clientId: string; userId: Id<'users'> }) {
  const { t } = useTranslation()
  const about = useQuery(api.weights.about, { clientId })
  // Here, so that it is still there after a visit to the form for a test of the coach's own.
  const [adding, setAdding] = useState<Adding | null>(null)
  useUnsaved(adding !== null && (adding.chosenId !== undefined || Object.keys(adding.changes).length > 0))
  const home = clientPath(clientId, 'tests')
  const path = usePath()
  const ownId = openedOwnTest(path)
  const choose = (chosenId: Adding['chosenId']) => setAdding({ changes: {}, ...adding, chosenId })
  if (about === undefined) return path === home ? <ClientConnecting clientId={clientId} page="tests" /> : <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  if (path === newTestPath(home)) return <OwnTestForm home={home} onSaved={choose} />
  if (ownId !== null) return <ChangeOwnTest key={ownId} home={home} id={ownId} onSaved={choose} onRemoved={() => choose(undefined)} />
  return (
    <TestsPage
      clientId={about.id}
      userId={userId}
      viewer="coach"
      home={home}
      header={
        <ClientHeader
          clientId={about.id}
          page="tests"
          name={about.name}
          action={<Button onClick={() => setAdding({ changes: {} })}>{t('tests.add')}</Button>}
        />
      }
      coaching={{ name: about.name, firstName: about.firstName, adding, onAdding: setAdding }}
    />
  )
}

/** The client's own. */
export function Tests({ clientId }: { clientId: Id<'users'> }) {
  return <TestsPage clientId={clientId} userId={clientId} viewer="client" home={TESTS} header={<AreaHeader page="tests" />} />
}

type PageProps = {
  clientId: Id<'users'>
  /** Who is signed in, whose timers they are. */
  userId: Id<'users'>
  viewer: Role
  /** The page's own address. */
  home: string
  header: ReactNode
  /** Only for the coach. */
  coaching?: Coaching
}

/** The tests, or at an address below them the cards for entering max lifts. What it says stays when they change places. */
function TestsPage(props: PageProps) {
  const { t } = useTranslation()
  const { clientId, home, coaching } = props
  // Null for the client until their coach has chosen the exercises.
  const maxes = useQuery(api.maxes.about, { clientId })
  const [said, setSaid] = useState('')
  /** On a phone, the card that is open: a test's id, or `max`. Here, so that it still is after entering max lifts. */
  const [unfolded, setUnfolded] = useState<string | null>(null)
  const isEntering = usePath() === newMaxesPath(home)
  const isNothingToEnter = isEntering && maxes !== undefined && !maxes?.exercises.some(canEnter)
  useEffect(() => {
    if (isNothingToEnter) goTo(home, { replace: true })
  }, [isNothingToEnter, home])
  return (
    <>
      <Said text={said} />
      {!isEntering ? (
        <TestCards {...props} maxes={maxes} unfolded={unfolded} onUnfold={setUnfolded} onSaid={setSaid} />
      ) : maxes && !isNothingToEnter ? (
        <EnterMaxes clientId={clientId} name={coaching?.name ?? undefined} maxes={maxes} home={home} onSaid={setSaid} />
      ) : (
        <Message>{t('backend.connecting')}</Message>
      )}
    </>
  )
}

/**
 * A card for each test with its latest result, then what the results say about each level. The timer of
 * a test takes their place at an address of its own; it replaces theirs, so that "Back" leaves both.
 */
function TestCards({
  clientId,
  userId,
  viewer,
  home,
  header,
  coaching,
  maxes,
  unfolded,
  onUnfold,
  onSaid: setSaid,
}: PageProps & {
  /** Undefined while they are loading, null when the client has no such test. */
  maxes: Maxes | null | undefined
  unfolded: string | null
  onUnfold: (id: string | null) => void
  /** Gets what has just happened, for a screen reader. */
  onSaid: (text: string) => void
}) {
  const { t } = useTranslation()
  const latest = useQuery(api.tests.latest, { clientId })
  // The test as it was then, for a sheet that is open when the test is taken off the client.
  const [opened, setOpened] = useState<{ test: Test; sheet: OpenedSheet; isByTimer?: boolean } | null>(null)
  const foldOf = (id: string): Fold => ({ isOpen: unfolded === id, onToggle: () => onUnfold(unfolded === id ? null : id) })
  const cards = useRef<HTMLDivElement>(null)
  // The card that opened the form is gone then, and with it the keyboard focus.
  const [timesTakenOff, setTimesTakenOff] = useState(0)
  useEffect(() => {
    if (timesTakenOff > 0) cards.current?.focus({ preventScroll: true })
  }, [timesTakenOff])
  // Nothing opened the form that a timer's end did, so the focus goes to the card of its test.
  const [timerClosed, setTimerClosed] = useState<{ place: number } | null>(null)
  useEffect(() => {
    const card = timerClosed && itemsOf(cards.current)[timerClosed.place]
    if (!card || document.activeElement !== document.body) return
    // On a phone, its header.
    ;(card.querySelector<HTMLElement>('h2 button') ?? card).focus({ preventScroll: true })
  }, [timerClosed])
  const builtIn = builtInTests(t)
  const tests: Test[] = [...builtIn, ...ownTestsOf(latest ?? [])]
  const resultsOf = (test: Test) => latest?.find((each) => each.test === test.id)
  const path = usePath()
  const timed = builtIn.find(({ id }) => id === timedTest(path))
  const runs = useRuns(userId)
  const runOf = (test: Test) => runs.find(({ trainingId }) => trainingId === testRunId(clientId, test.id))?.run
  const { change } = useRun(userId, timed ? testRunId(clientId, timed.id) : '')
  const run = timed && runOf(timed)
  const isAstray = path !== home && !run
  useEffect(() => {
    if (isAstray) goTo(home, { replace: true })
  }, [isAstray, home])
  const live = opened && tests.find(({ id }) => id === opened.test.id)
  const open = live ?? opened?.test
  const isGone = !live
  const close = () => setOpened(null)

  if (timed && run) {
    return (
      <TestTimer
        test={timed}
        run={run}
        change={change}
        last={resultsOf(timed)?.last?.numbers}
        onBack={() => goTo(home, { replace: true })}
        onEnd={() => {
          setOpened({ test: timed, sheet: 'new', isByTimer: true })
          goTo(home, { replace: true })
        }}
      />
    )
  }
  const openTimer = (test: Test) => {
    close()
    goTo(testTimerPath(home, test.id), { replace: true })
  }
  if (latest === undefined || maxes === undefined) {
    return (
      <Page>
        {header}
        <p role="status">{t('backend.connecting')}</p>
      </Page>
    )
  }
  return (
    <Page>
      {header}
      <Moving ref={cards} tabIndex={-1} className="grid gap-4 outline-none max-md:[overflow-anchor:none] md:grid-cols-2">
        {tests.map((test) => (
          <TestCard
            key={test.id}
            test={test}
            results={resultsOf(test)}
            run={runOf(test)}
            coaching={coaching}
            fold={foldOf(test.id)}
            onTimer={() => openTimer(test)}
            onOpen={(sheet) => setOpened({ test, sheet })}
          />
        ))}
        {maxes && <MaxLiftsCard clientId={clientId} maxes={maxes} coaching={coaching} home={home} fold={foldOf('max')} onSaid={setSaid} />}
      </Moving>
      <Levels tests={builtIn} latest={latest} viewer={viewer} />
      {open && opened?.sheet === 'new' && (
        <NewResult
          clientId={clientId}
          userId={userId}
          test={open}
          last={resultsOf(open)?.last?.numbers}
          isGone={isGone}
          onTimer={() => openTimer(open)}
          onSaved={setSaid}
          onClose={() => {
            close()
            if (opened.isByTimer) setTimerClosed({ place: tests.findIndex(({ id }) => id === open.id) })
          }}
        />
      )}
      {open && opened?.sheet === 'earlier' && <EarlierResults clientId={clientId} test={open} isGone={isGone} onClose={close} />}
      {coaching && open && 'isMine' in open && opened?.sheet === 'adjust' && (
        <AdjustTest
          test={open}
          name={coaching.name}
          hasResults={!!resultsOf(open)?.last}
          isGone={isGone}
          onSaved={setSaid}
          onTakenOff={() => setTimesTakenOff(timesTakenOff + 1)}
          onClose={close}
        />
      )}
      {coaching?.adding && (
        <AddTest
          clientId={clientId}
          firstName={coaching.firstName}
          adding={coaching.adding}
          onChange={coaching.onAdding}
          onNew={() => goTo(newTestPath(home))}
          onChangeOwn={(id) => goTo(ownTestPath(home, id))}
          onAdded={setSaid}
          onClose={() => coaching.onAdding(null)}
        />
      )}
    </Page>
  )
}

/** Whether its time isn't up yet; says so as soon as it is. */
function useIsRunning(run: Run | undefined): boolean {
  const [, setChecks] = useState(0)
  const isRunning = !!run && settle(run, Date.now()).endedAt === null
  useEffect(() => {
    if (!run || !isRunning) return
    const check = () => setChecks((checks) => checks + 1)
    const timer = setTimeout(check, leftOf(run, Date.now()) * 1000)
    // A locked phone stops the clock of the page, which would then be late.
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [run, isRunning])
  return isRunning
}

function TestCard({
  test,
  results,
  run,
  coaching,
  fold,
  onTimer,
  onOpen,
}: {
  test: Test
  results: Latest | undefined
  /** Its timer, until its result is saved. */
  run: Run | undefined
  coaching: Coaching | undefined
  fold: Fold
  onTimer: () => void
  onOpen: (sheet: OpenedSheet) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const isNarrow = useIsNarrow()
  const isTimed = useIsRunning(run)
  const { last = null, before = null } = results ?? {}
  const change = last && before && changeSince(test, last.numbers, before.numbers)
  const facts = last ? resultFacts(test, last.numbers, t, language) : []
  return (
    <FoldingCard
      title={test.name}
      summary={
        last ? (
          <span className="flex flex-wrap gap-x-4 gap-y-0.5 font-bold">
            {facts.map(({ what, text }) => (
              <Fragment key={what}>
                <Fact icon={TEST_ICONS[what]} label={`${quantityName(test, what, t)}:`}>
                  {text}
                </Fact>{' '}
              </Fragment>
            ))}
          </span>
        ) : (
          <span>{t('tests.none')}</span>
        )
      }
      badge={'isMine' in test && (!coaching ? <Badge word={t('tests.fromCoach')} /> : test.isMine && <Badge word={t('tests.mine')} />)}
      action={
        'isMine' in test &&
        coaching && (
          <button
            type="button"
            aria-label={
              coaching.firstName ? t('tests.changeFor', { name: coaching.firstName, test: test.name }) : t('tests.changeForNoName', { test: test.name })
            }
            onClick={() => onOpen('adjust')}
            className={`${ICON_BUTTON} h-12`}
          >
            <Pencil aria-hidden className="size-5" />
          </button>
        )
      }
      how={test.how}
      fold={fold}
    >
      {last ? (
        <>
          {/* At the bottom, so that they line up with those of the card beside it. */}
          <NumberRows className="mt-auto">
            {facts.map(({ what, text }) => (
              <NumberRow key={what} icon={TEST_ICONS[what]} label={quantityName(test, what, t)} value={text} />
            ))}
          </NumberRows>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {formatPastDay(last.date, now, language)}{' '}
            {change && (
              <>
                {change.is !== 'same' && <ChangeBadge change={change.is} isWritten />}{' '}
                <span className="font-semibold">{changeText(test, change, t, language)}</span>
              </>
            )}
          </p>
        </>
      ) : (
        !isNarrow && <p className="mt-auto">{t('tests.none')}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button className={CARD_BUTTON} onClick={isTimed ? onTimer : () => onOpen('new')}>
          {t(isTimed ? 'endurance.toTimer' : run ? 'tests.enterResult' : 'tests.newResult')}
        </Button>
        {last && (
          <Button look="quiet" className={CARD_BUTTON} onClick={() => onOpen('earlier')}>
            {t('tests.earlier')}
          </Button>
        )}
      </div>
    </FoldingCard>
  )
}

/** The pulse and the pace or speed of each level, as its latest test measured them. A level without one is left out. */
function Levels({ tests, latest, viewer }: { tests: BuiltInTest[]; latest: Latest[]; viewer: Role }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const known = tests.flatMap((test) => {
    const last = latest.find((each) => each.test === test.id)?.last
    // How far it was says nothing about a training.
    return last ? [{ test, facts: resultFacts(test, last.numbers, t, language).filter(({ what }) => what !== 'distance') }] : []
  })
  if (known.length === 0) return null
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-extrabold md:text-3xl">{t('tests.levels')}</h2>
        <p className="text-lg">{t(viewer === 'coach' ? 'tests.levelsCoach' : 'tests.levelsClient')}</p>
      </div>
      <ul className="grid gap-2 md:grid-cols-3 md:gap-3">
        {known.map(({ test, facts }) => (
          <li key={test.id} className="flex items-center gap-4 bg-quiet px-4 py-3">
            <LevelMark level={test.level} isBig />
            <span className="flex min-w-0 flex-col">
              <strong className="font-semibold">{t(`endurance.levels.${test.level}`)}</strong>{' '}
              <span className="flex flex-wrap gap-x-4 text-lg font-semibold">
                {facts.map(({ what, text }) => (
                  <Fact key={what} icon={TEST_ICONS[what]} label={`${t(`tests.quantities.${what}`)}:`}>
                    {text}
                  </Fact>
                ))}
              </span>{' '}
              {t(`tests.builtIn.${test.id}.from`)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

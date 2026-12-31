import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SIDES, type Side } from '../../../convex/model/bodyFigure'
import { Choice } from '../../components/Choice'
import { Leaving } from '../../components/Leaving'
import { OverFigure } from '../../components/OverFigure'
import { StayingMap } from '../../components/StayingMap'
import { CHAINS, LIMBS, linesOf, PLANES, type Limb, type Spot } from '../../lib/chains'
import { muscleName } from '../../lib/muscles'
import { pointUnder, positionOf } from '../../lib/points'
import { useIsPhone } from '../../lib/useIsPhone'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'
/** How far from its middle a point takes a tap, in pixels: 44 across. The nearest one is taken. */
const REACH = 22

/** Muscles that work together in one plane of movement, one chain at a time. */
export function BodyPlanes() {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const [place, setPlace] = useState(0)
  const [side, setSide] = useState<Side>('front')
  const [chosen, setChosen] = useState<Spot['muscle'] | null>(null)
  const [hidden, setHidden] = useState<readonly Limb[]>([])
  const chain = CHAINS[place]!
  const spots = chain.spots.filter(({ limb }) => !hidden.includes(limb))
  const show = (index: number) => {
    setPlace(index)
    setChosen(null)
    setSide(CHAINS[index]!.spots[0]!.place.side)
  }
  const choose = (spot: Spot) => {
    setChosen(spot.muscle)
    setSide(spot.place.side)
  }
  const toggle = (limb: Limb) => {
    if (hidden.includes(limb)) return setHidden(hidden.filter((each) => each !== limb))
    setHidden([...hidden, limb])
    if (spots.some((spot) => spot.limb === limb && spot.muscle === chosen)) setChosen(null)
  }

  const arrow = (Icon: LucideIcon, label: string, index: number) => (
    <button
      type="button"
      aria-label={label}
      disabled={!CHAINS[index]}
      onClick={() => show(index)}
      className={`flex size-11 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white disabled:cursor-default disabled:opacity-40 ${FOCUS}`}
    >
      <Icon aria-hidden strokeWidth={2.5} className="size-5" />
    </button>
  )
  const picker = (
    <div className="flex items-center gap-2">
      {arrow(ChevronLeft, t('chains.previous'), place - 1)}
      <span className="relative flex min-w-0 flex-1 flex-col items-center text-center">
        <select
          aria-label={t('chains.chain')}
          value={place}
          onChange={(event) => show(Number(event.target.value))}
          className="peer absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {PLANES.map((plane) => (
            <optgroup key={plane} label={t(`chains.planes.${plane}`)}>
              {CHAINS.map(
                ({ id, plane: its }, index) =>
                  its === plane && (
                    <option key={id} value={index}>
                      {t(`chains.names.${id}`)}
                    </option>
                  ),
              )}
            </optgroup>
          ))}
        </select>
        <span className="text-lg leading-tight font-extrabold peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action md:text-2xl">{t(`chains.names.${chain.id}`)}</span>
        <span className="leading-tight md:text-lg">{t(`chains.planes.${chain.plane}`)}</span>
      </span>
      {arrow(ChevronRight, t('chains.next'), place + 1)}
    </div>
  )
  // The list is the keyboard's and a screen reader's way to the points.
  const figure = (each: Side) => (
    <OverFigure
      key={each}
      side={each}
      className={isPhone ? 'h-[min(22rem,max(44dvh,15rem),80vw)]' : 'h-120'}
      onTap={(event) => {
        const spot = pointUnder(spots, event, event.currentTarget.getBoundingClientRect(), each, REACH)
        if (spot) choose(spot)
      }}
      drawing={linesOf(spots.filter(({ place }) => place.side === each)).map((line, index) => (
        <polyline
          key={index}
          points={line.map(({ x, y }) => `${x},${y}`).join(' ')}
          className="fill-none stroke-ink"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      ))}
    >
      {chain.spots
        .filter(({ place }) => place.side === each)
        .map(({ muscle, limb, place, number }) => (
          <span
            key={`${chain.id} ${muscle}`}
            style={positionOf(place)}
            className={`absolute flex size-7 -translate-1/2 items-center justify-center rounded-full border-2 border-ink text-sm font-extrabold motion-safe:transition-opacity motion-safe:duration-(--time-fade) motion-safe:ease-fade ${hidden.includes(limb) ? 'pointer-events-none opacity-0' : 'cursor-pointer'} ${muscle === chosen ? 'z-10 bg-ink text-white' : LIMBS[limb]}`}
          >
            {number}
          </span>
        ))}
    </OverFigure>
  )
  const parts = (
    <div role="group" aria-label={t('chains.parts')} className="flex flex-wrap gap-2 max-lg:flex-col lg:justify-center">
      {(Object.keys(LIMBS) as Limb[]).map((limb) => {
        const isOn = !hidden.includes(limb)
        return (
          <button
            key={limb}
            type="button"
            aria-pressed={isOn}
            onClick={() => toggle(limb)}
            className={`flex min-h-11 cursor-pointer items-center gap-2 border-2 border-ink px-2.5 text-left leading-tight font-semibold ${isOn ? 'bg-white' : 'bg-transparent line-through opacity-60'} ${FOCUS}`}
          >
            <span className={`size-4 flex-none rounded-full border-2 border-ink ${isOn ? LIMBS[limb] : ''}`} />
            {t(`chains.limbs.${limb}`)}
          </button>
        )
      })}
    </div>
  )
  // The gaps are inside the rows, to close with them, and leave room for the outline of a focused one.
  const list = (
    <ol key={chain.id} className="-m-1">
      {chain.spots.map((spot) => (
        <li key={spot.muscle}>
          <Leaving isGone={hidden.includes(spot.limb)}>
            <div className="p-1">
              <button
                type="button"
                aria-pressed={spot.muscle === chosen}
                onClick={() => choose(spot)}
                className="flex min-h-11 w-full cursor-pointer items-center gap-3 border-2 border-ink bg-white px-3 text-left font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white"
              >
                <span className={`flex size-7 flex-none items-center justify-center rounded-full border-2 border-ink text-sm font-extrabold text-ink ${LIMBS[spot.limb]}`}>{spot.number}</span>
                {muscleName(spot.muscle, t)}
              </button>
            </div>
          </Leaving>
        </li>
      ))}
    </ol>
  )
  const name = (
    <p aria-live="polite" className={chosen ? 'border-2 border-ink bg-signal p-2.5 text-lg leading-tight font-extrabold wrap-break-word max-[22rem]:p-2 max-[24rem]:text-base' : 'p-1 leading-snug'}>
      {chosen ? muscleName(chosen, t) : t('chains.hint')}
    </p>
  )

  return (
    <StayingMap
      map={
        isPhone ? (
          <>
            {picker}
            <div className="flex gap-3">
              {figure(side)}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <Choice
                  isTight
                  label={t('points.side')}
                  options={SIDES.map((value) => ({ value, label: t(`points.sides.${value}`) }))}
                  value={side}
                  onChange={setSide}
                />
                {parts}
                {name}
              </div>
            </div>
          </>
        ) : (
          <>
            {picker}
            <div className="flex justify-center gap-4 py-2">{SIDES.map(figure)}</div>
            {parts}
          </>
        )
      }
    >
      {list}
    </StayingMap>
  )
}

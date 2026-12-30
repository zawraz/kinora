import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SIDES, type Side } from '../../../convex/model/bodyFigure'
import { Figure } from '../../components/BodyMap'
import { Choice } from '../../components/Choice'
import { OverFigure } from '../../components/OverFigure'
import { StayingMap } from '../../components/StayingMap'
import { MIRRORS } from '../../lib/bodyMap'
import { LAYERS, muscleName, REGIONS, type Layer, type LayerMuscle } from '../../lib/muscles'
import { useIsPhone } from '../../lib/useIsPhone'

/** The muscles on the surface or under it, each with what it does. Only a picture: it counts no sets. */
export function BodyLayers() {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const [layer, setLayer] = useState<Layer>('surface')
  const [side, setSide] = useState<Side>('front')
  const [chosen, setChosen] = useState<LayerMuscle['id'] | null>(null)
  const muscles = LAYERS[layer]
  const choose = ({ id, sides }: LayerMuscle) => {
    setChosen(id)
    if (!sides.includes(side)) setSide(sides[0]!)
  }

  // The list is the keyboard's and a screen reader's way to the muscles.
  const size = isPhone ? 'h-[min(22rem,max(44dvh,15rem),80vw)]' : 'h-120'
  const figure = (each: Side) =>
    layer === 'surface' ? (
      <div key={each} aria-hidden className="flex-none">
        <Figure
          side={each}
          fillOf={(part) => (part === chosen ? 'fill-signal' : 'fill-white')}
          onToggle={setChosen}
          className={`block ${size}`}
        />
      </div>
    ) : (
      <OverFigure
        key={each}
        side={each}
        isPale
        className={size}
        drawing={MIRRORS.map((mirror) => (
          <g key={mirror ?? 'half'} transform={mirror}>
            {muscles
              .filter(({ sides }) => sides.includes(each))
              .map(({ id, shape }) => (
                <path
                  key={id}
                  d={shape}
                  strokeWidth="1"
                  strokeLinejoin="round"
                  onClick={() => setChosen(id)}
                  className={`cursor-pointer stroke-map-line ${id === chosen ? 'fill-signal' : 'fill-card-b'}`}
                />
              ))}
          </g>
        ))}
      />
    )
  const about = (
    <div aria-live="polite" className={chosen ? 'border-2 border-ink bg-signal p-3 max-[22rem]:p-2 md:p-4' : 'p-1'}>
      {chosen ? (
        <>
          <h2 className="text-lg leading-tight font-extrabold wrap-break-word max-[24rem]:text-base md:text-2xl">{muscleName(chosen, t)}</h2>
          <p className="pt-1 leading-snug md:text-lg">{t(`muscles.does.${chosen}`)}</p>
        </>
      ) : (
        <p className="lg:text-center">{t('muscles.hint')}</p>
      )}
    </div>
  )
  const layers = (
    <Choice
      isTight={isPhone}
      label={t('muscles.layer')}
      options={(['surface', 'deep'] as const).map((value) => ({ value, label: t(`muscles.layers.${value}`) }))}
      value={layer}
      onChange={(value) => {
        setLayer(value)
        setChosen(null)
      }}
    />
  )

  return (
    <StayingMap
      map={
        isPhone ? (
          <div className="flex gap-3">
            {figure(side)}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {layers}
              <Choice
                isTight
                label={t('points.side')}
                options={SIDES.map((value) => ({ value, label: t(`points.sides.${value}`) }))}
                value={side}
                onChange={setSide}
              />
              {about}
            </div>
          </div>
        ) : (
          <>
            {layers}
            <div className="flex justify-center gap-4 py-2">{SIDES.map(figure)}</div>
            {about}
          </>
        )
      }
    >
      {REGIONS.map((region) => (
        <section key={region} className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold md:text-2xl">{t(`muscles.regions.${region}`)}</h2>
          <div className="flex flex-wrap gap-2">
            {muscles
              .filter((muscle) => muscle.region === region)
              .map((muscle) => (
                <button
                  key={muscle.id}
                  type="button"
                  aria-pressed={muscle.id === chosen}
                  onClick={() => choose(muscle)}
                  className="min-h-11 cursor-pointer bg-quiet px-3 text-left font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-action aria-pressed:text-white"
                >
                  {muscleName(muscle.id, t)}
                </button>
              ))}
          </div>
        </section>
      ))}
    </StayingMap>
  )
}

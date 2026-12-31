import { useTranslation } from 'react-i18next'
import type { BodyPart } from '../../../convex/model/bodyParts'
import { BodyMap } from '../../components/BodyMap'
import type { useGuide } from '../../lib/useGuide'
import { Guide } from './Guide'

/** What the question mark by an exercise's name shows: the body parts it works, then how to do it. */
export function About({ bodyParts, guide }: { bodyParts: readonly BodyPart[]; guide: ReturnType<typeof useGuide> }) {
  const { t } = useTranslation()
  return (
    <>
      {bodyParts.length > 0 && (
        <div className="flex justify-center">
          <BodyMap
            label={`${t('client.bodyParts')}: ${bodyParts.map((part) => t(`bodyParts.${part}`)).join(', ')}`}
            fillOf={(part) => (bodyParts.includes(part) ? 'fill-action' : 'fill-white')}
            className="h-24 md:h-32"
          />
        </div>
      )}
      {guide && <Guide {...guide} />}
    </>
  )
}

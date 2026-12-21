import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'

/** How to do an exercise from the library: pictures and steps. Shows nothing when it has neither. */
export function Guide({ libraryId }: { libraryId: Id<'library'> }) {
  const { t } = useTranslation()
  const guide = useQuery(api.library.guide, { id: libraryId })
  const [broken, setBroken] = useState<string[]>([])
  if (!guide) return null
  const images = guide.images.filter((image) => !broken.includes(image))
  if (images.length === 0 && guide.instructions.length === 0) return null

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-xl font-bold md:text-2xl">{t('library.howTo')}</h3>
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        {images.length > 0 && (
          <div className="grid flex-1 grid-cols-2 gap-2 self-start">
            {images.map((image, index) => (
              <img
                key={image}
                src={image}
                alt={t('library.picture', { number: index + 1 })}
                onError={() => setBroken((before) => [...before, image])}
                className="aspect-3/2 w-full rounded-2xl bg-quiet object-contain"
              />
            ))}
          </div>
        )}
        {guide.instructions.length > 0 && (
          <ol lang="en" className="flex max-w-prose flex-1 list-decimal flex-col gap-2 pl-6 text-lg marker:font-bold">
            {guide.instructions.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { useGuide } from '../../lib/useGuide'

/** How to do an exercise: videos, pictures and steps. */
export function Guide({ instructions, images: links, videos, language }: NonNullable<ReturnType<typeof useGuide>>) {
  const { t } = useTranslation()
  const [broken, setBroken] = useState<string[]>([])
  const working = links.filter((image) => !broken.includes(image))
  // With nothing else to show, their descriptions are better than an empty page.
  const images = working.length > 0 || instructions.length > 0 || videos.length > 0 ? working : links

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-xl font-bold md:text-2xl">{t('library.howTo')}</h3>
      {videos.length > 0 && (
        <div className="flex flex-wrap items-start gap-3">
          {videos.map(({ site, embedUrl, isUpright }, index) => (
            <iframe
              key={embedUrl}
              src={embedUrl}
              title={t('library.video', { site, number: index + 1 })}
              loading="lazy"
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              // YouTube refuses to play without knowing the site it is on.
              referrerPolicy="strict-origin-when-cross-origin"
              className={`w-full rounded-2xl bg-quiet ${isUpright ? 'aspect-9/16 max-w-80' : 'aspect-video max-w-2xl'}`}
            />
          ))}
        </div>
      )}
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
        {instructions.length > 0 && (
          <ol
            lang={language}
            className="flex max-w-prose flex-1 list-decimal flex-col gap-2 pl-6 text-lg wrap-anywhere marker:font-bold"
          >
            {instructions.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

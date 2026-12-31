import { expect, it } from 'vitest'
import { en } from './en'
import { pl } from './pl'

const textsOf = (texts: object): string[] => Object.values(texts).flatMap((each) => (typeof each === 'string' ? each : textsOf(each as object)))

it('calls every training done once a cycle, never a round', () => {
  expect(textsOf(en).filter((text) => /\brounds?\b/i.test(text))).toEqual([])
  expect(textsOf(pl).filter((text) => /(?<!\p{L})rund/iu.test(text))).toEqual([])
})

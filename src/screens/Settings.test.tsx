import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { setLanguage } from '../i18n'
import { Settings } from './Settings'

it.each([
  ['pl', 'Wersja 1.2.3'],
  ['en', 'Version 1.2.3'],
] as const)('ends with the version (%s), also for someone who isn’t signed in', (language, text) => {
  setLanguage(language)
  render(<Settings online={false} />)
  expect(screen.getByRole('main').lastElementChild).toHaveTextContent(new RegExp(`^${text}$`))
})

import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'
import { setLanguage } from './i18n'
import { t } from './test/t'

it('shows the app and says when no backend is configured', () => {
  render(<App online={false} />)
  expect(screen.getByRole('heading', { name: 'Kinora' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent(t('backend.missing'))
})

it('follows the chosen language', () => {
  setLanguage('en')
  render(<App online={false} />)
  expect(screen.getByText('Workout tracker')).toBeInTheDocument()
})

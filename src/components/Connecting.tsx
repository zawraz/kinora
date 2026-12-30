import { useTranslation } from 'react-i18next'
import { usePutHeaderBack } from '../lib/headerBack'
import { goBack, isMainScreen, usePath } from '../lib/path'
import { Message } from './Message'

/** While a screen waits for the server. The header already has what the screen will have there. */
export function Connecting() {
  const { t } = useTranslation()
  const path = usePath()
  usePutHeaderBack(isMainScreen(path) ? null : goBack)
  return <Message>{t('backend.connecting')}</Message>
}

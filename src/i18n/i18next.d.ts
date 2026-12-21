import 'i18next'
import type { Messages } from './pl'

// Keys are checked against the Polish messages: a typo or a missing key fails the type check.
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Messages }
    returnNull: false
  }
}

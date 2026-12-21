/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { expect, it } from 'vitest'
import { api } from './_generated/api'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

it('answers ok', async () => {
  expect(await convexTest(schema, modules).query(api.status.get, {})).toBe('ok')
})

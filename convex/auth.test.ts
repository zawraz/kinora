import { describe, expect, it } from 'vitest'
import { signInOrigins } from './model/signInOrigins'

describe('signInOrigins', () => {
  it('allows only the local app when nothing is set', () => {
    expect(signInOrigins(undefined, undefined)).toEqual(['http://localhost:5173'])
  })

  it('allows only the site itself in production', () => {
    expect(signInOrigins('https://getkinora.netlify.app', undefined)).toEqual(['https://getkinora.netlify.app'])
  })

  it("adds the site's deploy previews and dev branch when asked", () => {
    const origins = signInOrigins(undefined, 'getkinora')
    expect(origins).toContain('http://localhost:5173')
    expect(origins).toContain('https://deploy-preview-2--getkinora.netlify.app')
    expect(origins).toContain('https://dev--getkinora.netlify.app')
    expect(origins).not.toContain('https://getkinora.netlify.app')
  })
})

import { describe, expect, it } from 'vitest'
import { BODY, clientPath, openedClient, POINTS, showsPoints } from './path'

describe('the addresses of a client', () => {
  it('open About without a page, and each page by its own', () => {
    expect(clientPath('u2')).toBe('/clients/u2')
    expect(openedClient('/clients/u2')).toEqual({ id: 'u2', page: 'about' })
    for (const page of ['plan', 'comments', 'review', 'report', 'remarks', 'goals', 'visits', 'body', 'measurements'] as const) {
      expect(clientPath('u2', page)).toBe(`/clients/u2/${page}`)
      expect(openedClient(`/clients/u2/${page}`)).toEqual({ id: 'u2', page })
    }
  })

  it('of the body map also say whether it shows the points', () => {
    for (const path of [BODY, clientPath('u2', 'body')]) {
      expect(showsPoints(path)).toBe(false)
      expect(showsPoints(path + POINTS)).toBe(true)
    }
    expect(openedClient(clientPath('u2', 'body') + POINTS)).toEqual({ id: 'u2', page: 'body' })
  })

  it('open About when the page is unknown, and nothing without a client', () => {
    expect(openedClient('/clients/u2/')).toEqual({ id: 'u2', page: 'about' })
    expect(openedClient('/clients/u2/toString')).toEqual({ id: 'u2', page: 'about' })
    for (const path of ['/', '/clients/', '/clients', '/plans/p1']) expect(openedClient(path)).toBeNull()
  })
})

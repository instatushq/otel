import { describe, expect, it } from 'vitest'
import { nextAppRoute } from '../src/next/route'

describe('nextAppRoute', () => {
  it('puts dynamic segment names back', () => {
    expect(nextAppRoute('/blog/hello-world', { slug: 'hello-world' })).toBe(
      '/blog/[slug]'
    )
  })

  it('folds a catch-all into one segment', () => {
    expect(
      nextAppRoute('/docs/guides/setup', { path: ['guides', 'setup'] })
    ).toBe('/docs/[...path]')
  })

  it('names each param by position when values repeat', () => {
    expect(
      nextAppRoute('/teams/1/projects/1', { team: '1', project: '1' })
    ).toBe('/teams/[team]/projects/[project]')
  })

  it('prefers the dynamic segment over a static one with the same text', () => {
    expect(nextAppRoute('/users/users', { id: 'users' })).toBe('/users/[id]')
  })

  it('matches encoded paths against decoded params', () => {
    expect(nextAppRoute('/caf%C3%A9', { name: 'café' })).toBe('/[name]')
  })

  it('skips an empty optional catch-all', () => {
    expect(nextAppRoute('/shop', { filters: [] })).toBe('/shop')
  })

  it('keeps static paths and the root as they are', () => {
    expect(nextAppRoute('/pricing', {})).toBe('/pricing')
    expect(nextAppRoute('/', null)).toBe('/')
  })

  it('has no route without a pathname', () => {
    expect(nextAppRoute(null, { slug: 'a' })).toBeUndefined()
  })
})

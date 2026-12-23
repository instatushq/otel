import { describe, expect, it } from 'vitest'
import { clientScript } from '../src/astro'
import { astroRoute, astroRoutes } from '../src/astro/route'

const resolved = [
  {
    type: 'page',
    origin: 'internal',
    pattern: '/_server-islands/[name]',
    patternRegex: /^\/_server-islands\/([^/]+?)\/?$/
  },
  { type: 'page', pattern: '/', patternRegex: /^\/$/ },
  {
    type: 'endpoint',
    pattern: '/api/search',
    patternRegex: /^\/api\/search\/?$/
  },
  { type: 'page', pattern: '/blog/rss', patternRegex: /^\/blog\/rss\/?$/ },
  {
    type: 'page',
    pattern: '/blog/[slug]',
    patternRegex: /^\/blog\/([^/]+?)\/?$/
  },
  {
    type: 'page',
    pattern: '/docs/[...path]',
    patternRegex: /^\/docs(?:\/(.*?))?\/?$/
  }
]

const routes = astroRoutes(resolved)

describe('astroRoutes', () => {
  it('keeps project pages in priority order as serialisable regex parts', () => {
    expect(routes.map(([, , pattern]) => pattern)).toEqual([
      '/',
      '/blog/rss',
      '/blog/[slug]',
      '/docs/[...path]'
    ])
    expect(routes[2]).toEqual(['^\\/blog\\/([^/]+?)\\/?$', '', '/blog/[slug]'])
  })
})

describe('astroRoute', () => {
  it('returns the first route whose pattern matches', () => {
    expect(astroRoute(routes, '/', '/blog/rss')).toBe('/blog/rss')
    expect(astroRoute(routes, '/', '/blog/hello/')).toBe('/blog/[slug]')
    expect(astroRoute(routes, '/', '/docs/a/b')).toBe('/docs/[...path]')
    expect(astroRoute(routes, '/', '/')).toBe('/')
  })

  it('matches decoded paths', () => {
    expect(astroRoute(routes, '/', '/blog/caf%C3%A9')).toBe('/blog/[slug]')
  })

  it('strips the base first', () => {
    expect(astroRoute(routes, '/site/', '/site/blog/hello')).toBe(
      '/blog/[slug]'
    )
    expect(astroRoute(routes, '/site', '/site')).toBe('/')
    expect(astroRoute(routes, '/site', '/elsewhere/blog/a')).toBeUndefined()
  })

  it('has no route for an unknown path', () => {
    expect(astroRoute(routes, '/', '/pricing')).toBeUndefined()
  })
})

describe('clientScript', () => {
  it('keeps regular-expression trace targets as RegExps', () => {
    const script = clientScript({
      options: {
        browserKey: 'ib_test',
        tracePropagationTargets: [
          'https://api.example.com',
          /^https:\/\/.*\.example\.com/i
        ]
      },
      base: '/',
      routes: []
    })
    const start = (setup: unknown) => setup
    const run = new Function(
      'start',
      script
        .replace(/^import .*$/m, '')
        .replace('start(setup)', 'return start(setup)')
    )
    const setup = run(start) as {
      options: { tracePropagationTargets: (string | RegExp)[] }
    }
    const [text, pattern] = setup.options.tracePropagationTargets

    expect(text).toBe('https://api.example.com')
    expect(pattern).toBeInstanceOf(RegExp)
    expect((pattern as RegExp).test('https://eu.example.com/v1')).toBe(true)
    expect((pattern as RegExp).flags).toBe('i')
  })
})

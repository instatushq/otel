import { describe, expect, it } from 'vitest'
import { svelteKitRoute } from '../src/sveltekit/route'

const to = (id: string | null) => ({ to: { route: { id } } })

describe('svelteKitRoute', () => {
  it('uses the route id', () => {
    expect(svelteKitRoute(to('/blog/[slug]'))).toBe('/blog/[slug]')
  })

  it('drops layout groups and param matchers', () => {
    expect(svelteKitRoute(to('/(shop)/items/[id=integer]'))).toBe('/items/[id]')
    expect(svelteKitRoute(to('/(marketing)'))).toBe('/')
  })

  it('keeps optional and rest params', () => {
    expect(svelteKitRoute(to('/[[lang]]/docs/[...path]'))).toBe(
      '/[[lang]]/docs/[...path]'
    )
  })

  it('has no route outside the app', () => {
    expect(svelteKitRoute(to(null))).toBeUndefined()
    expect(svelteKitRoute({ to: null })).toBeUndefined()
  })
})

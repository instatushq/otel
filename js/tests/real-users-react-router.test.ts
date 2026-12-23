import { describe, expect, it } from 'vitest'
import { reactRouterRoute } from '../src/react-router/route'

const match = (pathname: string, path?: string) => ({
  pathname,
  route: { path }
})

describe('reactRouterRoute', () => {
  it('joins nested route paths', () => {
    expect(
      reactRouterRoute([
        match('/', '/'),
        match('/users', 'users'),
        match('/users/42', ':id')
      ])
    ).toBe('/users/:id')
  })

  it('skips layout and index routes without a path', () => {
    expect(
      reactRouterRoute([
        match('/'),
        match('/settings', 'settings'),
        match('/settings')
      ])
    ).toBe('/settings')
  })

  it('restarts at an absolute child path', () => {
    expect(
      reactRouterRoute([
        match('/', '/'),
        match('/admin', 'admin'),
        match('/admin/reports/7', '/admin/reports/:reportId')
      ])
    ).toBe('/admin/reports/:reportId')
  })

  it('keeps splats and drops trailing slashes', () => {
    expect(
      reactRouterRoute([match('/', '/'), match('/files/a/b', 'files/*')])
    ).toBe('/files/*')
    expect(reactRouterRoute([match('/docs/', 'docs/')])).toBe('/docs')
  })

  it('gives the root route as /', () => {
    expect(reactRouterRoute([match('/', '/')])).toBe('/')
  })

  it('has no route when nothing matched', () => {
    expect(reactRouterRoute([match('', '/')])).toBeUndefined()
    expect(reactRouterRoute([])).toBeUndefined()
    expect(reactRouterRoute(undefined)).toBeUndefined()
  })
})

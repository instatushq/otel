import { describe, expect, it } from 'vitest'
import { tanStackRoute } from '../src/tanstack-router/route'

const match = (fullPath: string | undefined, status = 'success') => ({
  fullPath,
  pathname: '/ignored',
  status
})

describe('tanStackRoute', () => {
  it('uses the leaf match full path, without pathless layouts', () => {
    expect(tanStackRoute([match('/'), match('/posts/$postId')])).toBe(
      '/posts/$postId'
    )
  })

  it('drops the trailing slash of index routes but keeps the root', () => {
    expect(tanStackRoute([match('/'), match('/posts/')])).toBe('/posts')
    expect(tanStackRoute([match('/')])).toBe('/')
  })

  it('has no route for a not-found match or no matches', () => {
    expect(tanStackRoute([match('/', 'notFound')])).toBeUndefined()
    expect(tanStackRoute([match(undefined)])).toBeUndefined()
    expect(tanStackRoute([])).toBeUndefined()
  })
})

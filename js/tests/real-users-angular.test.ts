import { describe, expect, it } from 'vitest'
import { angularRoute, type AngularSnapshotLike } from '../src/angular/route'

const chain = (...paths: (string | null)[]): AngularSnapshotLike => {
  let snapshot: AngularSnapshotLike | null = null
  for (const path of [...paths].reverse()) {
    snapshot = {
      routeConfig: path === null ? null : { path },
      firstChild: snapshot
    }
  }
  return { routeConfig: null, firstChild: snapshot }
}

describe('angularRoute', () => {
  it('joins the primary branch route paths', () => {
    expect(angularRoute(chain('users', ':id'))).toBe('/users/:id')
  })

  it('skips empty layout paths and multi-segment paths stay whole', () => {
    expect(angularRoute(chain('', 'admin/reports', '', ':reportId'))).toBe(
      '/admin/reports/:reportId'
    )
  })

  it('gives the root and the wildcard route', () => {
    expect(angularRoute(chain(''))).toBe('/')
    expect(angularRoute(chain('**'))).toBe('/**')
  })
})

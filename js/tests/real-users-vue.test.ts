import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routeTracker } from '../src/browser/rum/start'
import { trackVueRouter, type VueRouterLike } from '../src/vue'
import { vueRoute } from '../src/vue/route'

vi.mock('../src/browser/rum/start', () => ({ routeTracker: vi.fn() }))

const route = (...paths: string[]) => ({
  matched: paths.map((path) => ({ path }))
})

describe('vueRoute', () => {
  it('uses the deepest matched record path', () => {
    expect(vueRoute(route('/users', '/users/:id'))).toBe('/users/:id')
  })

  it('drops the regex groups Nuxt adds to file routes', () => {
    expect(vueRoute(route('/posts/:id()'))).toBe('/posts/:id')
    expect(vueRoute(route('/:slug(.*)*'))).toBe('/:slug*')
  })

  it('has no route when nothing matched', () => {
    expect(vueRoute(route())).toBeUndefined()
  })
})

describe('trackVueRouter', () => {
  const track = vi.fn()

  beforeEach(() => {
    vi.mocked(routeTracker).mockReturnValue(track)
    vi.stubGlobal('window', {})
  })

  it('starts on the first resolved route, then follows confirmed navigations', async () => {
    let afterEach: Parameters<VueRouterLike['afterEach']>[0] = () => {}
    const router: VueRouterLike = {
      currentRoute: { value: route('/') },
      isReady: () => Promise.resolve(),
      afterEach: (guard) => {
        afterEach = guard
      }
    }
    trackVueRouter(router, { browserKey: 'ib_key' })
    afterEach(route('/'), route('/'))
    expect(track).not.toHaveBeenCalled()

    await Promise.resolve()
    expect(track).toHaveBeenLastCalledWith('/')

    afterEach(route('/users/:id'), route('/'), { type: 4 })
    expect(track).toHaveBeenCalledTimes(1)

    afterEach(route('/users/:id'), route('/'))
    expect(track).toHaveBeenLastCalledWith('/users/:id')
    expect(routeTracker).toHaveBeenCalledWith({
      framework: 'vue',
      browserKey: 'ib_key'
    })
  })
})

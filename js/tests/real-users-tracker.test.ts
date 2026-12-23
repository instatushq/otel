import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErrorLogRecord } from '../src/core/attributes'

const emitted: ErrorLogRecord[] = []
const resources: Record<string, unknown>[] = []

vi.mock('../src/browser/transport', () => ({
  createBrowserTransport: ({
    resource
  }: {
    resource: Record<string, unknown>
  }) => {
    resources.push(resource)
    return { emit: (record: ErrorLogRecord) => emitted.push(record) }
  }
}))

vi.mock('web-vitals/attribution', () => ({
  onCLS: vi.fn(),
  onFCP: vi.fn(),
  onINP: vi.fn(),
  onLCP: vi.fn(),
  onTTFB: vi.fn()
}))

// Sampling draws one Uint32 from crypto; ids draw longer arrays and stay real.
const queueRandom = () => {
  const queue: number[] = []
  const real = crypto.getRandomValues.bind(crypto)
  const fill = (array: Uint8Array | Uint32Array) => {
    const value = array instanceof Uint32Array ? queue.shift() : undefined
    if (value === undefined) return real(array)
    array[0] = Math.floor(value * 2 ** 32)
    return array
  }
  const spy = vi
    .spyOn(crypto, 'getRandomValues')
    .mockImplementation(fill as typeof crypto.getRandomValues)
  return {
    next: (...values: number[]) => queue.push(...values),
    restore: () => spy.mockRestore()
  }
}

const KEY = 'ib_Q2x8fT1mVb7cR4kZp0aLwE9s'

const views = () =>
  emitted
    .filter((record) => record.body === 'browser.page_view')
    .map((record) => ({
      path: record.attributes['url.path'],
      route: record.attributes['instatus.route']
    }))

describe('routeTracker', () => {
  beforeEach(() => {
    emitted.length = 0
    resources.length = 0
    vi.resetModules()
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', { webdriver: false })
    vi.stubGlobal('document', { referrer: '' })
    vi.stubGlobal('location', {
      hostname: 'shop.example.com',
      pathname: '/',
      search: ''
    })
  })

  const navigate = (pathname: string) => {
    vi.stubGlobal('location', {
      hostname: 'shop.example.com',
      pathname,
      search: ''
    })
  }

  it('counts the first view, then one view per committed path with its route', async () => {
    const { routeTracker } = await import('../src/browser/rum/start')
    const track = routeTracker({ browserKey: KEY })
    track('/')
    navigate('/users/42')
    track('/users/:id')
    track('/users/:id')
    navigate('/users/7')
    track('/users/:id')
    expect(views()).toEqual([
      { path: '/', route: '/' },
      { path: '/users/42', route: '/users/:id' },
      { path: '/users/7', route: '/users/:id' }
    ])
  })

  it('starts once per page, and a remounted tracker reads its own route', async () => {
    const { routeTracker } = await import('../src/browser/rum/start')
    routeTracker({ browserKey: KEY })('/')
    const remounted = routeTracker({ browserKey: KEY })
    remounted('/')
    navigate('/pricing')
    remounted('/pricing')
    expect(views()).toEqual([
      { path: '/', route: '/' },
      { path: '/pricing', route: '/pricing' }
    ])
  })

  it('sends resources with the view they loaded in', async () => {
    let observed: ((list: { getEntries: () => unknown[] }) => void) | undefined
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        constructor(callback: typeof observed) {
          observed = callback
        }
        observe() {}
        takeRecords() {
          return []
        }
      }
    )
    const { routeTracker } = await import('../src/browser/rum/start')
    const track = routeTracker({ browserKey: KEY })
    track('/')
    const firstView = emitted[0].attributes['instatus.view_id']
    expect(
      (globalThis as Record<symbol, unknown>)[
        Symbol.for('instatus.otel.rum.view')
      ]
    ).toBe(firstView)
    observed?.({
      getEntries: () => [
        {
          name: 'https://cdn.example.com/app.js?v=3',
          initiatorType: 'script',
          startTime: 10,
          duration: 90
        }
      ]
    })
    navigate('/pricing')
    track('/pricing')
    expect(emitted.map((record) => record.body)).toEqual([
      'browser.page_view',
      'browser.resource',
      'browser.page_view'
    ])
    expect(emitted[1].attributes).toMatchObject({
      'instatus.view_id': firstView,
      'instatus.route': '/',
      'url.full': 'https://cdn.example.com/app.js'
    })
  })

  it('keeps INP and CLS on the first view after an in-app navigation', async () => {
    const vitals = await import('web-vitals/attribution')
    const { routeTracker } = await import('../src/browser/rum/start')
    const track = routeTracker({ browserKey: KEY })
    track('/')
    const firstView = emitted[0].attributes['instatus.view_id']
    navigate('/pricing')
    track('/pricing')
    const report = (name: 'INP' | 'CLS') => {
      const onMetric = name === 'INP' ? vitals.onINP : vitals.onCLS
      const callback = vi.mocked(onMetric).mock.calls.at(-1)?.[0]
      callback?.({ name, value: 300, attribution: {} } as never)
    }
    report('INP')
    report('CLS')
    const reported = emitted.filter(
      (record) => record.body === 'browser.web_vital'
    )
    expect(reported).toHaveLength(2)
    for (const record of reported) {
      expect(record.attributes['instatus.view_id']).toBe(firstView)
    }
  })

  it('dates the first view from the document start', async () => {
    const { routeTracker } = await import('../src/browser/rum/start')
    routeTracker({ browserKey: KEY })('/')
    expect(emitted[0].timestampMs).toBe(performance.timeOrigin)
  })

  it('counts a back-forward cache return as a new view with its own vitals', async () => {
    const listeners: Record<string, (event: unknown) => void> = {}
    vi.stubGlobal('window', {
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener
      }
    })
    const vitals = await import('web-vitals/attribution')
    const { routeTracker } = await import('../src/browser/rum/start')
    routeTracker({ browserKey: KEY })('/')
    const firstView = emitted[0].attributes['instatus.view_id']
    const onINP = vi.mocked(vitals.onINP).mock.calls.at(-1)?.[0]
    onINP?.({ name: 'INP', value: 300, attribution: {} } as never)
    listeners.pageshow?.({ persisted: false, timeStamp: 10 })
    listeners.pageshow?.({ persisted: true, timeStamp: 5000 })
    onINP?.({
      name: 'INP',
      value: 200,
      attribution: { interactionTime: 7000 }
    } as never)
    const pageViews = emitted.filter(
      (record) => record.body === 'browser.page_view'
    )
    expect(pageViews).toHaveLength(2)
    const restoredView = pageViews[1].attributes['instatus.view_id']
    expect(restoredView).not.toBe(firstView)
    expect(
      emitted
        .filter((record) => record.body === 'browser.web_vital')
        .map((record) => record.attributes['instatus.view_id'])
    ).toEqual([firstView, restoredView])
    expect(emitted.at(-1)?.attributes['browser.web_vital.phase.start']).toBe(
      2000
    )
  })

  it('times the first click after a return from the return in init too', async () => {
    const listeners: Record<string, (event: unknown) => void> = {}
    vi.stubGlobal('window', {
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener
      }
    })
    vi.stubGlobal('history', {})
    vi.stubGlobal('addEventListener', vi.fn())
    const vitals = await import('web-vitals/attribution')
    const { init } = await import('../src/browser/rum/index')
    init({ browserKey: KEY })
    const onINP = vi.mocked(vitals.onINP).mock.calls.at(-1)?.[0]
    const click = (interactionTime: number) => {
      onINP?.({
        name: 'INP',
        value: 200,
        attribution: { interactionTime }
      } as never)
      return emitted.at(-1)?.attributes['browser.web_vital.phase.start']
    }
    expect(click(1500)).toBe(1500)
    listeners.pageshow?.({ persisted: true, timeStamp: 600_000 })
    expect(click(602_000)).toBe(2000)
  })

  it('samples late vitals with their own view, not a later session', async () => {
    const { SESSION_IDLE_MS } = await import('../src/browser/rum/session')
    const random = queueRandom()
    const clock = vi.spyOn(Date, 'now')

    const visitAcrossSessions = async (first: number, second: number) => {
      emitted.length = 0
      vi.resetModules()
      vi.stubGlobal('window', {})
      navigate('/')
      const vitals = await import('web-vitals/attribution')
      const { routeTracker } = await import('../src/browser/rum/start')
      random.next(first, second)
      clock.mockReturnValue(1_000_000)
      const track = routeTracker({ browserKey: KEY, sessionSampleRate: 0.5 })
      track('/')
      clock.mockReturnValue(1_000_000 + SESSION_IDLE_MS + 1)
      navigate('/pricing')
      track('/pricing')
      vi.mocked(vitals.onINP).mock.calls.at(-1)?.[0]?.({
        name: 'INP',
        value: 300,
        attribution: {}
      } as never)
      return emitted.filter((record) => record.body === 'browser.web_vital')
    }

    expect(await visitAcrossSessions(0.1, 0.9)).toHaveLength(1)
    expect(await visitAcrossSessions(0.9, 0.1)).toHaveLength(0)
    expect(
      emitted.filter((record) => record.body === 'browser.page_view')
    ).toHaveLength(1)
    random.restore()
    clock.mockRestore()
  })

  it('sends buffered requests with the sampling of the view they belong to', async () => {
    const { SESSION_IDLE_MS } = await import('../src/browser/rum/session')
    let entries: unknown[] = []
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        observe() {}
        takeRecords() {
          const taken = entries
          entries = []
          return taken
        }
      }
    )
    vi.stubGlobal('performance', { now: () => 0, timeOrigin: 0 })
    const random = queueRandom()
    const clock = vi.spyOn(Date, 'now')
    const resourceAt = (pathname: string) => ({
      name: `https://shop.example.com${pathname}`,
      initiatorType: 'img',
      startTime: 10,
      duration: 50,
      responseEnd: 60
    })
    const visit = (path: string) =>
      vi.stubGlobal('location', {
        hostname: 'shop.example.com',
        pathname: path,
        search: '',
        href: `https://shop.example.com${path}`
      })

    const flushedAcrossSessions = async (first: number, second: number) => {
      emitted.length = 0
      vi.resetModules()
      vi.stubGlobal('window', {})
      visit('/')
      const { routeTracker } = await import('../src/browser/rum/start')
      random.next(first, second)
      clock.mockReturnValue(1_000_000)
      const track = routeTracker({ browserKey: KEY, sessionSampleRate: 0.5 })
      track('/')
      entries = [resourceAt('/hero.png')]
      clock.mockReturnValue(1_000_000 + SESSION_IDLE_MS + 1)
      visit('/pricing')
      track('/pricing')
      return emitted.filter((record) => record.body === 'browser.resource')
    }

    expect(await flushedAcrossSessions(0.1, 0.9)).toHaveLength(1)
    expect(await flushedAcrossSessions(0.9, 0.1)).toHaveLength(0)
    random.restore()
    clock.mockRestore()
  })

  it('names the installing framework in the resource', async () => {
    const { routeTracker } = await import('../src/browser/rum/start')
    routeTracker({ browserKey: KEY, framework: 'vue' })('/')
    expect(resources[0]['instatus.framework']).toBe('vue')
  })

  it('captures nothing when captureRequests is false', async () => {
    const PerformanceObserver = vi.fn()
    vi.stubGlobal('PerformanceObserver', PerformanceObserver)
    const { routeTracker } = await import('../src/browser/rum/start')
    routeTracker({ browserKey: KEY, captureRequests: false })('/')
    expect(PerformanceObserver).not.toHaveBeenCalled()
  })

  it('stays off without a key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { routeTracker } = await import('../src/browser/rum/start')
    const track = routeTracker({})
    track('/')
    track('/')
    expect(emitted).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

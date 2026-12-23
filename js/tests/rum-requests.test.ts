import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErrorLogRecord } from '../src/core/attributes'
import {
  REQUEST_LIMITS,
  captureRequests,
  createRequestBuffer,
  resourceAttributes,
  type CapturedRequest
} from '../src/browser/rum/requests'
import type { RumView } from '../src/browser/rum/records'
import {
  matchesTarget,
  newTraceparent,
  parseTraceTargets,
  traceIdOf
} from '../src/browser/rum/traceparent'

const INGEST = 'https://api.instatus.com/v1/browser/ib_key/v1/logs'
const TRACEPARENT = /^00-([\da-f]{32})-[\da-f]{16}-01$/
const EXISTING = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'

const view = (viewId: string): RumView => ({
  sessionId: 's1',
  viewId,
  domain: 'shop.example.com',
  path: '/checkout',
  sampleRate: 1
})

const timing = (
  name: string,
  overrides: Partial<PerformanceResourceTiming> = {}
) =>
  ({
    name,
    initiatorType: 'img',
    startTime: 120,
    duration: 80,
    transferSize: 2048,
    responseStatus: 200,
    domainLookupStart: 0,
    domainLookupEnd: 0,
    connectStart: 0,
    connectEnd: 0,
    secureConnectionStart: 0,
    requestStart: 130,
    responseStart: 170,
    responseEnd: 200,
    ...overrides
  }) as PerformanceResourceTiming

const captured = (kind: 'resource' | 'request', duration: number) =>
  ({ kind, at: 0, duration, attributes: {} }) as CapturedRequest

describe('createRequestBuffer', () => {
  it('keeps the slowest of each kind up to its cap', () => {
    const buffer = createRequestBuffer()
    for (let index = 1; index <= 25; index++)
      buffer.add(captured('resource', index))
    for (let index = 1; index <= 35; index++)
      buffer.add(captured('request', index))
    const taken = buffer.take()
    const resources = taken.filter((item) => item.kind === 'resource')
    const requests = taken.filter((item) => item.kind === 'request')
    expect(resources).toHaveLength(REQUEST_LIMITS.resource)
    expect(requests).toHaveLength(REQUEST_LIMITS.request)
    expect(Math.min(...resources.map((item) => item.duration))).toBe(6)
    expect(Math.min(...requests.map((item) => item.duration))).toBe(6)
  })

  it('counts what earlier flushes of the view already sent', () => {
    const buffer = createRequestBuffer()
    for (let index = 0; index < 15; index++)
      buffer.add(captured('resource', 10))
    expect(buffer.take()).toHaveLength(15)
    for (let index = 0; index < 15; index++)
      buffer.add(captured('resource', 20))
    expect(buffer.take()).toHaveLength(5)
    buffer.add(captured('resource', 99))
    expect(buffer.take()).toHaveLength(0)
  })
})

describe('resourceAttributes', () => {
  it('sends timing from view start and only the phases the browser measured', () => {
    expect(
      resourceAttributes(
        timing('https://cdn.example.com/hero.jpg', {
          domainLookupStart: 100,
          domainLookupEnd: 104.4,
          connectStart: 104.4,
          secureConnectionStart: 108,
          connectEnd: 115
        }),
        'https://cdn.example.com/hero.jpg',
        20
      )
    ).toEqual({
      'url.full': 'https://cdn.example.com/hero.jpg',
      'browser.resource.initiator_type': 'img',
      'browser.resource.start': 100,
      'browser.resource.duration': 80,
      'browser.resource.transfer_size': 2048,
      'http.response.status_code': 200,
      'browser.resource.phase.dns': 4,
      'browser.resource.phase.connect': 11,
      'browser.resource.phase.tls': 7,
      'browser.resource.phase.wait': 40,
      'browser.resource.phase.download': 30
    })
  })

  it('names fonts by extension and leaves out what a cross-origin entry hides', () => {
    const attributes = resourceAttributes(
      timing('https://fonts.example.com/inter.woff2', {
        initiatorType: 'css',
        transferSize: 0,
        responseStatus: 0,
        requestStart: 0,
        responseStart: 0,
        responseEnd: 0
      }),
      'https://fonts.example.com/inter.woff2',
      0
    )
    expect(attributes['browser.resource.initiator_type']).toBe('font')
    expect(attributes['browser.resource.transfer_size']).toBe(0)
    expect(attributes['http.response.status_code']).toBeUndefined()
    expect(
      Object.keys(attributes).filter((key) => key.includes('.phase.'))
    ).toEqual([])
  })
})

describe('trace targets', () => {
  it('compares parsed origins, so a lookalike host never matches', () => {
    const targets = ['https://api.example.com']
    expect(matchesTarget('https://api.example.com/orders', targets)).toBe(true)
    expect(
      matchesTarget('https://api.example.com.evil.com/orders', targets)
    ).toBe(false)
    expect(matchesTarget('http://api.example.com/orders', targets)).toBe(false)
    expect(
      matchesTarget('https://eu.api.example.com/x', [/\.api\.example\.com\//])
    ).toBe(true)
    expect(matchesTarget('https://api.example.com/x', ['not a url'])).toBe(
      false
    )
  })

  it('matches a global regex target on every request', () => {
    const targets = [/api\.example\.com/g]
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(matchesTarget('https://api.example.com/orders', targets)).toBe(
        true
      )
    }
  })

  it('reads data-trace-targets as space-separated http origins', () => {
    expect(
      parseTraceTargets(
        ' https://api.example.com  javascript:alert(1) /relative http://x.test '
      )
    ).toEqual(['https://api.example.com', 'http://x.test'])
    expect(parseTraceTargets(undefined)).toEqual([])
  })

  it('makes sampled W3C traceparents and reads their trace id', () => {
    const header = newTraceparent()
    expect(header).toMatch(TRACEPARENT)
    expect(traceIdOf(header)).toBe(header.split('-')[1])
    expect(traceIdOf(EXISTING.toUpperCase())).toBe(
      '4bf92f3577b34da6a3ce929d0e0e4736'
    )
    expect(traceIdOf(null)).toBeUndefined()
  })
})

type FetchCall = { input: RequestInfo | URL; init?: RequestInit }

describe('captureRequests', () => {
  let fetchCalls: FetchCall[]
  let observed: ((list: { getEntries: () => unknown[] }) => void) | undefined
  let listeners: Record<string, () => void>
  let emitted: ErrorLogRecord[]
  let xhrHeaders: [string, string][]

  beforeEach(() => {
    fetchCalls = []
    observed = undefined
    listeners = {}
    emitted = []
    xhrHeaders = []
    class FakeXhr {
      open() {}
      setRequestHeader(name: string, value: string) {
        xhrHeaders.push([name, value])
      }
      send() {}
    }
    vi.stubGlobal('window', {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        fetchCalls.push({ input, init })
        return Promise.resolve({ status: 200 })
      },
      XMLHttpRequest: FakeXhr,
      addEventListener: (type: string, listener: () => void) => {
        listeners[type] = listener
      }
    })
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (type: string, listener: () => void) => {
        listeners[type] = listener
      }
    })
    vi.stubGlobal('location', { href: 'https://shop.example.com/checkout' })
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
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const start = (targets: (string | RegExp)[] = []) => {
    const capture = captureRequests({
      ingestUrl: INGEST,
      tracePropagationTargets: targets,
      emit: (record) => emitted.push(record)
    })
    capture.startView(view('v1'), 0)
    return capture
  }

  const feed = (...entries: PerformanceResourceTiming[]) =>
    observed?.({ getEntries: () => entries })

  const headerOf = (call: FetchCall) =>
    new Headers(call.init?.headers).get('traceparent')

  const fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    (window.fetch as (input: RequestInfo | URL, init?: RequestInit) => unknown)(
      input,
      init
    )

  it('adds traceparent only to target origins and records its trace id', () => {
    const capture = start(['https://api.example.com'])
    fetch('https://api.example.com/orders/42?token=secret', {
      method: 'post'
    })
    fetch('https://other.example.com/feed')
    const header = headerOf(fetchCalls[0])
    expect(header).toMatch(TRACEPARENT)
    expect(headerOf(fetchCalls[1])).toBeNull()
    feed(
      timing('https://api.example.com/orders/42?token=secret', {
        initiatorType: 'fetch',
        duration: 300
      }),
      timing('https://other.example.com/feed', { initiatorType: 'fetch' })
    )
    capture.startView(view('v2'), 1000)
    expect(emitted.map((record) => record.attributes)).toEqual([
      expect.objectContaining({
        'event.name': 'browser.request',
        'instatus.view_id': 'v1',
        'url.full': 'https://api.example.com/orders/42',
        'browser.resource.initiator_type': 'fetch',
        'browser.resource.duration': 300,
        'http.request.method': 'POST',
        'instatus.trace_id': header?.split('-')[1]
      }),
      expect.objectContaining({
        'url.full': 'https://other.example.com/feed',
        'http.request.method': 'GET'
      })
    ])
    expect(emitted[1].attributes['instatus.trace_id']).toBeUndefined()
  })

  it('adds nothing when no targets are set', () => {
    start()
    fetch('https://shop.example.com/api/cart')
    expect(fetchCalls[0].init).toBeUndefined()
  })

  it('keeps an existing traceparent and records its trace id', () => {
    const capture = start(['https://api.example.com'])
    const headers = new Headers({ TraceParent: EXISTING, 'X-Other': '1' })
    fetch('https://api.example.com/orders', { headers })
    fetch(
      new Request('https://api.example.com/items', {
        headers: { traceparent: EXISTING, accept: 'application/json' }
      })
    )
    expect(fetchCalls[0].init?.headers).toBe(headers)
    expect(fetchCalls[1].init).toBeUndefined()
    feed(
      timing('https://api.example.com/orders', { initiatorType: 'fetch' }),
      timing('https://api.example.com/items', { initiatorType: 'fetch' })
    )
    capture.startView(view('v2'), 1000)
    expect(
      emitted.map((record) => record.attributes['instatus.trace_id'])
    ).toEqual([
      '4bf92f3577b34da6a3ce929d0e0e4736',
      '4bf92f3577b34da6a3ce929d0e0e4736'
    ])
  })

  const traceIds = () =>
    emitted.map((record) => record.attributes['instatus.trace_id'])

  it('matches same-URL requests to their entries by start, not by order', () => {
    const now = vi.spyOn(performance, 'now')
    const capture = start(['https://api.example.com'])
    now.mockReturnValue(100)
    fetch('https://api.example.com/graphql', { method: 'POST' })
    now.mockReturnValue(300)
    fetch('https://api.example.com/graphql', { method: 'POST' })
    const [first, second] = fetchCalls.map((call) => headerOf(call))
    feed(
      timing('https://api.example.com/graphql', {
        initiatorType: 'fetch',
        startTime: 300.4,
        duration: 50
      }),
      timing('https://api.example.com/graphql', {
        initiatorType: 'fetch',
        startTime: 100.2,
        duration: 400
      })
    )
    capture.startView(view('v2'), 1000)
    expect(
      emitted.map((record) => [
        record.attributes['browser.resource.duration'],
        record.attributes['instatus.trace_id']
      ])
    ).toEqual([
      [400, first?.split('-')[1]],
      [50, second?.split('-')[1]]
    ])
  })

  it('does not hand a request from an ended view to the next one', () => {
    const now = vi.spyOn(performance, 'now')
    const capture = start(['https://api.example.com'])
    now.mockReturnValue(100)
    fetch('https://api.example.com/cart')
    capture.startView(view('v2'), 500)
    feed(
      timing('https://api.example.com/cart', {
        initiatorType: 'fetch',
        startTime: 100
      })
    )
    now.mockReturnValue(900)
    fetch('https://api.example.com/cart')
    feed(
      timing('https://api.example.com/cart', {
        initiatorType: 'fetch',
        startTime: 900
      })
    )
    capture.startView(view('v3'), 2000)
    expect(traceIds()).toEqual([headerOf(fetchCalls[1])?.split('-')[1]])
  })

  it('keeps the headers of a Request when it adds traceparent', () => {
    start(['https://api.example.com'])
    fetch(
      new Request('https://api.example.com/items', {
        headers: { accept: 'application/json' }
      })
    )
    const headers = new Headers(fetchCalls[0].init?.headers)
    expect(headers.get('accept')).toBe('application/json')
    expect(headers.get('traceparent')).toMatch(TRACEPARENT)
  })

  it('never touches or records its own ingest requests', () => {
    const capture = start(['https://api.instatus.com'])
    fetch(INGEST, { method: 'POST', body: '{}' })
    expect(headerOf(fetchCalls[0])).toBeNull()
    feed(
      timing(INGEST, { initiatorType: 'fetch' }),
      timing(INGEST, { initiatorType: 'beacon' })
    )
    capture.startView(view('v2'), 1000)
    expect(emitted).toEqual([])
  })

  it('propagates on XHR unless the app set its own traceparent', () => {
    start(['https://api.example.com'])
    const Xhr = (window as unknown as { XMLHttpRequest: typeof XMLHttpRequest })
      .XMLHttpRequest
    const plain = new Xhr()
    plain.open('GET', 'https://api.example.com/a')
    plain.send()
    expect(xhrHeaders).toEqual([
      ['traceparent', expect.stringMatching(TRACEPARENT)]
    ])
    xhrHeaders = []
    const own = new Xhr()
    own.open('GET', 'https://api.example.com/b')
    own.setRequestHeader('traceparent', EXISTING)
    own.send()
    expect(xhrHeaders).toEqual([['traceparent', EXISTING]])
  })

  it('sends at view end, on hide, and drops entries from before the view', () => {
    const capture = start()
    feed(timing('https://cdn.example.com/a.js', { initiatorType: 'script' }))
    ;(document as { visibilityState: string }).visibilityState = 'hidden'
    listeners.visibilitychange()
    expect(emitted).toHaveLength(1)
    expect(emitted[0].attributes).toMatchObject({
      'event.name': 'browser.resource',
      'browser.resource.initiator_type': 'script'
    })
    capture.startView(view('v2'), 500)
    feed(
      timing('https://cdn.example.com/late.js', { startTime: 400 }),
      timing('https://cdn.example.com/next.js', { startTime: 650 })
    )
    listeners.pagehide()
    expect(emitted.map((record) => record.attributes['url.full'])).toEqual([
      'https://cdn.example.com/a.js',
      'https://cdn.example.com/next.js'
    ])
    expect(emitted[1].attributes).toMatchObject({
      'instatus.view_id': 'v2',
      'browser.resource.start': 150
    })
  })
})

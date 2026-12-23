import type { Attributes, ErrorLogRecord } from '../../core/attributes'
import { onceOn } from '../instrument'
import {
  RESOURCE_PREFIX,
  bareUrl,
  requestRecord,
  type RequestKind,
  type RumView
} from './records'
import {
  matchesTarget,
  newTraceparent,
  traceIdOf,
  type TraceTarget
} from './traceparent'

export const REQUEST_LIMITS: Record<RequestKind, number> = {
  resource: 20,
  request: 30
}

export type CapturedRequest = {
  kind: RequestKind
  at: number
  duration: number
  attributes: Attributes
}

const REQUEST_INITIATORS = /^(fetch|xmlhttprequest)$/
const MAX_PENDING = 50
const FONT = /\.(woff2?|ttf|otf|eot)$/i
const TRACKER = Symbol.for('instatus.otel.rum.requests')

// Fonts load with the stylesheet or preload that asked for them, so their
// extension names them; every other initiator is sent as the browser gives it.
export const initiatorOf = (initiatorType: string, url: string) =>
  FONT.test(url) ? 'font' : initiatorType

// Cross-origin resources without Timing-Allow-Origin report zeros, so only
// phases the browser measured are sent.
export const resourceAttributes = (
  entry: PerformanceResourceTiming,
  url: string,
  viewStart: number
) => {
  const attributes: Attributes = {
    'url.full': url,
    [`${RESOURCE_PREFIX}initiator_type`]: initiatorOf(entry.initiatorType, url),
    [`${RESOURCE_PREFIX}start`]: Math.round(entry.startTime - viewStart),
    [`${RESOURCE_PREFIX}duration`]: Math.round(entry.duration),
    [`${RESOURCE_PREFIX}transfer_size`]: entry.transferSize
  }
  if (entry.responseStatus)
    attributes['http.response.status_code'] = entry.responseStatus
  const phase = (name: string, from: number, to: number) => {
    if (from > 0 && to > from)
      attributes[`${RESOURCE_PREFIX}phase.${name}`] = Math.round(to - from)
  }
  phase('dns', entry.domainLookupStart, entry.domainLookupEnd)
  phase('connect', entry.connectStart, entry.connectEnd)
  phase('tls', entry.secureConnectionStart, entry.connectEnd)
  phase('wait', entry.requestStart, entry.responseStart)
  phase('download', entry.responseStart, entry.responseEnd)
  return attributes
}

// Over the cap the slowest are kept, and the cap counts what earlier flushes of
// the same view already sent.
export const createRequestBuffer = () => {
  const kept: Record<RequestKind, CapturedRequest[]> = {
    resource: [],
    request: []
  }
  const sent: Record<RequestKind, number> = { resource: 0, request: 0 }
  return {
    add: (captured: CapturedRequest) => {
      const list = kept[captured.kind]
      list.push(captured)
      list.sort((a, b) => b.duration - a.duration)
      list.length = Math.min(
        list.length,
        Math.max(0, REQUEST_LIMITS[captured.kind] - sent[captured.kind])
      )
    },
    take: () => {
      const taken = [...kept.resource, ...kept.request]
      sent.resource += kept.resource.length
      sent.request += kept.request.length
      kept.resource = []
      kept.request = []
      return taken
    }
  }
}

type Tracker = (
  method: string | undefined,
  url: string,
  traceparent: string | null
) => string | undefined

// Patched once per page, so the patch looks up whichever capture is running.
// The tracker only parses inside try/catch, so it never throws into the app.
const begin: Tracker = (...args) =>
  (window as unknown as Record<symbol, Tracker | undefined>)[TRACKER]?.(...args)

const instrumentFetch = () => {
  const original = window.fetch
  if (!original) return
  window.fetch = function (
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit
  ) {
    try {
      const request = input instanceof Request ? input : null
      const headers = new Headers(init?.headers ?? request?.headers)
      const header = begin(
        init?.method ?? request?.method,
        request ? request.url : String(input),
        headers.get('traceparent')
      )
      if (header) {
        headers.set('traceparent', header)
        init = { ...init, headers }
      }
    } catch {
      // The request goes out unchanged.
    }
    return original.call(this, input as RequestInfo, init)
  } as typeof window.fetch
}

type OpenedRequest = { method: string; url: string; traceparent: string | null }

const instrumentXhr = () => {
  const prototype = window.XMLHttpRequest?.prototype
  if (!prototype) return
  const opened = new WeakMap<XMLHttpRequest, OpenedRequest>()
  const { open, send, setRequestHeader } = prototype
  prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    opened.set(this, {
      method: String(args[0]),
      url: String(args[1]),
      traceparent: null
    })
    return (open as (...openArgs: unknown[]) => void).apply(this, args)
  } as typeof open
  prototype.setRequestHeader = function (name, value) {
    const details = opened.get(this)
    if (details && name.toLowerCase() === 'traceparent')
      details.traceparent = value
    return setRequestHeader.call(this, name, value)
  }
  prototype.send = function (body) {
    const details = opened.get(this)
    const header =
      details && begin(details.method, details.url, details.traceparent)
    if (header) setRequestHeader.call(this, 'traceparent', header)
    return send.call(this, body)
  }
}

export type RequestCaptureOptions = {
  ingestUrl: string
  tracePropagationTargets?: TraceTarget[]
  emit: (record: ErrorLogRecord) => void
}

export type RequestCapture = {
  startView: (view: RumView, startedAt: number) => void
}

type PendingRequest = {
  url: string
  method: string
  mark: number
  traceId?: string
}

// Timing comes from resource timing for fetch and XHR too; the patches only
// note each request's method and trace id, matched to its entry by URL and
// the closest start, since same-URL requests can finish out of order.
// Call it before creating the transport: listeners run in the order they were
// added, so the view-end flush lands in the transport's unload beacon.
export const captureRequests = ({
  ingestUrl,
  tracePropagationTargets = [],
  emit
}: RequestCaptureOptions): RequestCapture => {
  let view: RumView | undefined
  let viewStart = 0
  let buffer = createRequestBuffer()
  const pending: PendingRequest[] = []
  let observer: PerformanceObserver | undefined

  const flush = () => {
    observer?.takeRecords().forEach(onEntry)
    if (view)
      for (const captured of buffer.take())
        emit(
          requestRecord(view, captured.kind, captured.attributes, captured.at)
        )
  }

  const claim = (url: string, startTime: number) => {
    let best: PendingRequest | undefined
    const gap = (request: PendingRequest) => Math.abs(request.mark - startTime)
    for (const request of pending)
      if (request.url === url && (!best || gap(request) < gap(best)))
        best = request
    if (best) pending.splice(pending.indexOf(best), 1)
    return best
  }

  const onResource = (entry: PerformanceResourceTiming) => {
    const url = bareUrl(entry.name, location.href)
    if (!url || url.startsWith(ingestUrl) || entry.initiatorType === 'beacon')
      return
    const isRequest = REQUEST_INITIATORS.test(entry.initiatorType)
    const request = isRequest ? claim(url, entry.startTime) : undefined
    if (!view || entry.startTime < viewStart) return
    const attributes = resourceAttributes(entry, url, viewStart)
    if (request) {
      attributes['http.request.method'] = request.method
      if (request.traceId) attributes['instatus.trace_id'] = request.traceId
    }
    buffer.add({
      kind: isRequest ? 'request' : 'resource',
      at: performance.timeOrigin + entry.startTime,
      duration: entry.duration,
      attributes
    })
  }

  const onEntry = (entry: PerformanceEntry) =>
    onResource(entry as PerformanceResourceTiming)

  const tracker: Tracker = (method, rawUrl, traceparent) => {
    const url = bareUrl(rawUrl, location.href)
    if (!url || url.startsWith(ingestUrl)) return undefined
    let header: string | undefined
    if (!traceparent && matchesTarget(url, tracePropagationTargets))
      header = newTraceparent()
    pending.push({
      url,
      method: (method || 'GET').toUpperCase(),
      mark: performance.now(),
      traceId: traceIdOf(header ?? traceparent)
    })
    if (pending.length > MAX_PENDING) pending.shift()
    return header
  }
  ;(window as unknown as Record<symbol, Tracker>)[TRACKER] = tracker
  onceOn('rum-fetch', () => {
    instrumentFetch()
    instrumentXhr()
  })

  try {
    observer = new PerformanceObserver((list) =>
      list.getEntries().forEach(onEntry)
    )
    observer.observe({ type: 'resource', buffered: true })
  } catch {
    // Without resource timing nothing is measured, but propagation still works.
  }

  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener?.('pagehide', flush)

  return {
    startView: (next, start) => {
      flush()
      view = next
      viewStart = start
      buffer = createRequestBuffer()
    }
  }
}

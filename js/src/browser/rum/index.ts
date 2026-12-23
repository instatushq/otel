import {
  onCLS,
  onFCP,
  onINP,
  onLCP,
  onTTFB,
  type MetricWithAttribution
} from 'web-vitals/attribution'
import { browserLogsUrl, isBrowserKey } from '../../core/dsn'
import { DEFAULT_INGEST_ORIGIN } from '../../core/endpoints'
import { resourceAttributes, type ResourceOptions } from '../../core/resource'
import { onceOn, watchHistory } from '../instrument'
import { createBrowserTransport } from '../transport'
import {
  clampRate,
  cleanRoute,
  pageViewRecord,
  webVitalRecord,
  type RumView
} from './records'
import { captureRequests } from './requests'
import {
  onRestore,
  publishView,
  randomId,
  resolveSession,
  sessionRate,
  sessionStore
} from './session'
import type { TraceTarget } from './traceparent'
import { vitalOf } from './vitals'

export type RumOptions = ResourceOptions & {
  browserKey?: string
  logsEndpoint?: string
  sessionSampleRate?: number
  routeName?: () => string | undefined
  enabled?: boolean
  captureRequests?: boolean
  tracePropagationTargets?: TraceTarget[]
}

type NetworkInformation = { effectiveType?: string }

const DEFAULT_SERVICE = 'web'

export const logsUrlOf = ({ browserKey, logsEndpoint }: RumOptions) => {
  if (logsEndpoint) return logsEndpoint
  if (browserKey && isBrowserKey(browserKey)) {
    return browserLogsUrl(DEFAULT_INGEST_ORIGIN, browserKey)
  }
  return null
}

export const effectiveType = () =>
  (navigator as Navigator & { connection?: NetworkInformation }).connection
    ?.effectiveType

export const init = (options: RumOptions) => {
  if (typeof window === 'undefined' || options.enabled === false) return false
  if (navigator.webdriver) return false
  const url = logsUrlOf(options)
  if (!url) {
    console.warn('[instatus] init needs a browserKey or a logsEndpoint')
    return false
  }

  const sampleRate = sessionRate(clampRate(options.sessionSampleRate))
  const store = sessionStore()
  let session = resolveSession({ store, now: Date.now(), sampleRate })
  let viewSampled = session.sampled
  const requests =
    options.captureRequests === false
      ? null
      : captureRequests({
          ingestUrl: url,
          tracePropagationTargets: options.tracePropagationTargets,
          emit: (record) => {
            if (viewSampled) sink.emit(record)
          }
        })
  const sink = createBrowserTransport({
    url,
    resource: resourceAttributes(options, 'webjs', DEFAULT_SERVICE)
  })

  const routeOf = () => {
    try {
      return cleanRoute(options.routeName?.())
    } catch {
      return undefined
    }
  }

  const emitView = (
    at: number,
    details: { referrer?: string; softNavigation?: boolean },
    timestampMs = Date.now()
  ) => {
    const view: RumView = {
      sessionId: session.id,
      viewId: randomId(8),
      domain: location.hostname,
      path: location.pathname,
      route: routeOf(),
      sampleRate: session.rate
    }
    publishView(view.viewId)
    requests?.startView(view, at)
    viewSampled = session.sampled
    if (viewSampled)
      sink.emit(
        pageViewRecord(
          view,
          {
            ...details,
            effectiveType: effectiveType(),
            sessionStart: session.isNew
          },
          timestampMs
        )
      )
    return view
  }

  let vitalsView = emitView(
    0,
    { referrer: document.referrer },
    performance.timeOrigin
  )
  let vitalsStart = 0
  let vitalsSampled = viewSampled

  const startView = (at: number, softNavigation?: boolean) => {
    session = resolveSession({ store, now: Date.now(), sampleRate })
    return emitView(at, { softNavigation })
  }

  let lastPath = location.pathname
  onceOn('rum-history', () =>
    watchHistory(() => {
      if (location.pathname === lastPath) return
      lastPath = location.pathname
      startView(performance.now(), true)
    })
  )

  onRestore((at) => {
    vitalsView = startView(at)
    vitalsStart = at
    vitalsSampled = viewSampled
  })

  // Every vital measures the whole document, in-app navigations included, so
  // it belongs to the first view. web-vitals reports a page's last values when
  // it is hidden, so anything after a back-forward return measures that return.
  const report = (metric: MetricWithAttribution) => {
    if (!vitalsSampled) return
    sink.emit(
      webVitalRecord(
        vitalsView,
        vitalOf(metric, location.href, vitalsStart),
        Date.now()
      )
    )
  }
  onLCP(report)
  onFCP(report)
  onTTFB(report)
  onINP(report)
  onCLS(report)
  return true
}

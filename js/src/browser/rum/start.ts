import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals/attribution'
import type { MetricWithAttribution } from 'web-vitals/attribution'
import { resourceAttributes } from '../../core/resource'
import { createBrowserTransport } from '../transport'
import { effectiveType, logsUrlOf, type RumOptions } from './index'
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
import { vitalOf } from './vitals'

export type RealUsersOptions = Omit<RumOptions, 'routeName'>

export type RumViews = { navigated: () => void }

type Started = {
  views: RumViews
  setRouteName: (routeName: RumOptions['routeName']) => void
}

const STARTED = Symbol.for('instatus.otel.rum.views')
const DEFAULT_SERVICE = 'web'

// Framework adapters start page views after their router commits a
// navigation, because routers write history before they update the route a
// routeName callback would read. init() keeps its own history-driven copy of
// this loop since the hosted /rum.js is generated from it.
export const startRum = (options: RumOptions): RumViews | null => {
  if (typeof window === 'undefined' || options.enabled === false) return null
  const carrier = window as unknown as Record<symbol, Started | undefined>
  const started = carrier[STARTED]
  if (started) {
    started.setRouteName(options.routeName)
    return started.views
  }
  if (navigator.webdriver) return null
  const url = logsUrlOf(options)
  if (!url) {
    console.warn('[instatus] Real users needs a browserKey or a logsEndpoint')
    return null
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

  let routeName = options.routeName

  const routeOf = () => {
    try {
      return cleanRoute(routeName?.())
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
  const navigated = () => {
    if (location.pathname === lastPath) return
    lastPath = location.pathname
    startView(performance.now(), true)
  }

  onRestore((at) => {
    vitalsView = startView(at)
    vitalsStart = at
    vitalsSampled = viewSampled
  })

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

  const views = { navigated }
  carrier[STARTED] = {
    views,
    setRouteName: (next) => {
      routeName = next
    }
  }
  return views
}

export const routeTracker = (options: RealUsersOptions) => {
  let route: string | undefined
  let views: RumViews | null | undefined
  return (next: string | undefined) => {
    route = next
    if (views === undefined)
      views = startRum({ ...options, routeName: () => route })
    views?.navigated()
  }
}

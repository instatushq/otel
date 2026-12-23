import { setClient, getGlobalScope } from '../core/api'
import { Client } from '../core/client'
import { resolvePublicLogsUrl } from '../core/endpoints'
import { createRateCap } from '../core/rate-cap'
import { resourceAttributes } from '../core/resource'
import { DEFAULT_MAX_BREADCRUMBS } from '../core/scope'
import type { Event, SharedOptions } from '../core/types'
import type { Sink } from '../core/client'
import {
  resolveIntegrations,
  setupIntegrations,
  type IntegrationOptions
} from '../core/integrations'
import { browserDefaultIntegrations } from './instrument'
import { currentViewId, liveSessionId, sessionStore } from './rum/session'
import { createBrowserTransport } from './transport'

export type BrowserOptions = SharedOptions &
  IntegrationOptions & {
    browserKey?: string
    logsEndpoint?: string
    headers?: Record<string, string>
    maxEventsPerPage?: number
  }

const DEFAULT_SERVICE = 'web'
const DEFAULT_MAX_EVENTS_PER_PAGE = 50

// Real users owns the session: errors only read it, so a page without RUM never
// gets a session id. The keys are stamped on the finished record because
// scope metadata drops instatus.* keys and filters anything named session.
export const withRumSession = (sink: Sink): Sink => ({
  ...sink,
  emit: (record, traceContext) => {
    const sessionId = liveSessionId(sessionStore(), Date.now())
    const viewId = currentViewId()
    const attributes = { ...record.attributes }
    if (sessionId) {
      attributes['session.id'] = sessionId
      if (viewId) attributes['instatus.view_id'] = viewId
    }
    sink.emit({ ...record, attributes }, traceContext)
  }
})

const withPageUrl = (event: Event): Event => {
  if (event.request?.url || typeof location === 'undefined') return event
  return { ...event, request: { ...event.request, url: location.href } }
}

export const initBrowserErrors = (options: BrowserOptions) => {
  const url = resolvePublicLogsUrl(options)
  if (!url) {
    console.warn('[instatus] init needs a dsn, a browserKey or a logsEndpoint')
    return undefined
  }
  const client = new Client({
    ...options,
    sink: withRumSession(
      createBrowserTransport({
        url,
        headers: options.headers,
        resource: resourceAttributes(options, 'webjs', DEFAULT_SERVICE)
      })
    ),
    rateCap: createRateCap(
      options.maxEventsPerPage ?? DEFAULT_MAX_EVENTS_PER_PAGE,
      Number.POSITIVE_INFINITY
    ),
    enrich: withPageUrl
  })
  setClient(client)
  const scope = getGlobalScope()
  scope.maxBreadcrumbs = options.maxBreadcrumbs ?? DEFAULT_MAX_BREADCRUMBS
  if (options.initialScope) scope.update(options.initialScope)
  if (options.enabled !== false) {
    setupIntegrations(
      resolveIntegrations(options, browserDefaultIntegrations),
      {
        ingestUrl: url
      }
    )
  }
  return client
}

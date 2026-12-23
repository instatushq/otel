import type { Attributes, ErrorLogRecord } from '../../core/attributes'

export const PAGE_VIEW_EVENT = 'browser.page_view'
export const WEB_VITAL_EVENT = 'browser.web_vital'
export const RESOURCE_EVENT = 'browser.resource'
export const REQUEST_EVENT = 'browser.request'
export const MAX_PATH_LENGTH = 2000
export const MAX_SELECTOR_LENGTH = 100
const MAX_ROUTE_LENGTH = 200
const VITAL_PREFIX = 'browser.web_vital.'
export const RESOURCE_PREFIX = 'browser.resource.'
const INFO_SEVERITY = 9

export type VitalName = 'LCP' | 'INP' | 'CLS' | 'TTFB' | 'FCP'

export type RumView = {
  sessionId: string
  viewId: string
  domain: string
  path: string
  route?: string
  sampleRate: number
}

export type PageViewDetails = {
  referrer?: string
  effectiveType?: string
  sessionStart: boolean
  softNavigation?: boolean
}

export type VitalAttribution = {
  target?: string
  url?: string
  size?: number
  interactionType?: string
  phases?: Record<string, number | undefined>
}

export type Vital = {
  name: VitalName
  value: number
  attribution?: VitalAttribution
}

export type RequestKind = 'resource' | 'request'

export const pathOnly = (path: string) => path.split(/[?#]/)[0]

// Query strings and fragments carry tokens and personal data, so URLs keep origin and path.
export const bareUrl = (value: string | undefined, base: string) => {
  if (!value) return undefined
  try {
    const url = new URL(value, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    return `${url.origin}${url.pathname}`.slice(0, MAX_PATH_LENGTH)
  } catch {
    return undefined
  }
}

export const hostOf = (value: string | undefined) => {
  if (!value) return undefined
  try {
    return new URL(value).host || undefined
  } catch {
    return undefined
  }
}

// Keeps the most specific end of a long selector, cut at a combinator when one fits.
export const trimSelector = (selector: string | undefined) => {
  if (!selector) return undefined
  const text = selector.trim()
  if (text.length <= MAX_SELECTOR_LENGTH) return text || undefined
  const parts = text.split('>').map((part) => part.trim())
  let kept = ''
  for (let index = parts.length - 1; index >= 0; index--) {
    const next = kept ? `${parts[index]}>${kept}` : parts[index]
    if (next.length > MAX_SELECTOR_LENGTH) break
    kept = next
  }
  return kept || text.slice(-MAX_SELECTOR_LENGTH)
}

export const cleanRoute = (route: unknown) => {
  if (typeof route !== 'string') return undefined
  const text = route.trim()
  if (!text || text.length > MAX_ROUTE_LENGTH) return undefined
  return text
}

// Ingest weights rows only by these rates, so the SDK samples at one of them,
// rounding down, rather than measuring 20% and having it counted as 25%.
const SAMPLE_RATES = [1, 0.5, 0.25, 0.1]

export const clampRate = (rate: unknown) => {
  const number = Number(rate)
  if (rate === undefined || rate === '' || !Number.isFinite(number)) return 1
  if (number <= 0) return 0
  return SAMPLE_RATES.find((allowed) => allowed <= number) ?? 0.1
}

const put = (attributes: Attributes, key: string, value: unknown) => {
  if (value === undefined || value === null || value === '') return
  if (typeof value === 'number' && !Number.isFinite(value)) return
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    attributes[key] = value
  }
}

const viewAttributes = (view: RumView) => {
  const attributes: Attributes = {
    'session.id': view.sessionId,
    'instatus.view_id': view.viewId,
    'url.domain': view.domain,
    'url.path': pathOnly(view.path).slice(0, MAX_PATH_LENGTH),
    'instatus.sample_rate': view.sampleRate
  }
  put(attributes, 'instatus.route', view.route)
  return attributes
}

const record = (
  eventName: string,
  attributes: Attributes,
  timestampMs: number
): ErrorLogRecord => ({
  timestampMs,
  severityNumber: INFO_SEVERITY,
  severityText: 'INFO',
  body: eventName,
  attributes: { 'event.name': eventName, ...attributes }
})

export const pageViewRecord = (
  view: RumView,
  details: PageViewDetails,
  timestampMs: number
) => {
  const attributes = viewAttributes(view)
  put(attributes, 'browser.referrer_host', hostOf(details.referrer))
  put(attributes, 'network.connection.effective_type', details.effectiveType)
  attributes['instatus.session_start'] = details.sessionStart
  put(attributes, 'instatus.soft_navigation', details.softNavigation)
  return record(PAGE_VIEW_EVENT, attributes, timestampMs)
}

export const webVitalRecord = (
  view: RumView,
  vital: Vital,
  timestampMs: number
) => {
  const attributes = viewAttributes(view)
  attributes[`${VITAL_PREFIX}name`] = vital.name
  attributes[`${VITAL_PREFIX}value`] = vital.value
  const attribution = vital.attribution ?? {}
  put(attributes, `${VITAL_PREFIX}target`, trimSelector(attribution.target))
  put(attributes, `${VITAL_PREFIX}url`, attribution.url)
  put(attributes, `${VITAL_PREFIX}size`, attribution.size)
  put(
    attributes,
    `${VITAL_PREFIX}interaction_type`,
    attribution.interactionType
  )
  for (const [phase, value] of Object.entries(attribution.phases ?? {})) {
    put(attributes, `${VITAL_PREFIX}phase.${phase}`, value)
  }
  return record(WEB_VITAL_EVENT, attributes, timestampMs)
}

export const requestRecord = (
  view: RumView,
  kind: RequestKind,
  attributes: Attributes,
  timestampMs: number
) =>
  record(
    kind === 'request' ? REQUEST_EVENT : RESOURCE_EVENT,
    { ...viewAttributes(view), ...attributes },
    timestampMs
  )

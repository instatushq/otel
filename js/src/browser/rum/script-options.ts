import { browserLogsUrl } from '../../core/dsn'
import { clampRate } from './records'
import { parseTraceTargets } from './traceparent'
import type { RumOptions } from './index'

export type ScriptData = {
  key?: string
  service?: string
  sampleRate?: string
  errors?: string
  endpoint?: string
  traceTargets?: string
  requests?: string
}

export type ErrorsScript = {
  src: string
  data: Record<string, string>
}

export type ScriptSetup = {
  options: RumOptions
  errorsScript: ErrorsScript | null
}

const httpBase = (value: string | undefined, base: string) => {
  if (!value) return null
  try {
    const url = new URL(value, base)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
  } catch {
    return null
  }
}

// data-endpoint names an intake origin; browser.js wants its full error path instead.
export const readScriptSetup = (
  data: ScriptData,
  scriptSrc: string,
  pageHref: string
): ScriptSetup | null => {
  const key = data.key
  const scriptBase = httpBase(scriptSrc, pageHref)
  if (!key || !scriptBase) return null
  const scriptOrigin = new URL(scriptBase).origin
  const endpoint = httpBase(data.endpoint, pageHref) ?? scriptOrigin
  const options: RumOptions = {
    logsEndpoint: browserLogsUrl(endpoint, key),
    serviceName: data.service,
    sessionSampleRate: clampRate(data.sampleRate)
  }
  const targets = parseTraceTargets(data.traceTargets)
  if (targets.length) options.tracePropagationTargets = targets
  if (data.requests === 'off') options.captureRequests = false
  if (data.errors === 'off') return { options, errorsScript: null }
  const errorsData: Record<string, string> = { key }
  if (data.service) errorsData.service = data.service
  if (endpoint !== scriptOrigin) {
    errorsData.endpoint = `${endpoint}/v1/browser/${key}`
  }
  return {
    options,
    errorsScript: { src: `${scriptOrigin}/browser.js`, data: errorsData }
  }
}

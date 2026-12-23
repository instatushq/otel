import { randomId } from './session'

export type TraceTarget = string | RegExp

export const newTraceparent = () => `00-${randomId(16)}-${randomId(8)}-01`

// Ingest validates the id, so this only picks out its field.
export const traceIdOf = (header: string | null | undefined) =>
  header?.split('-')[1]?.toLowerCase()

// A string target names an origin; comparing parsed origins keeps
// api.example.com from matching api.example.com.evil.com.
// search() ignores a regex's lastIndex, so a /g target matches every request.
export const matchesTarget = (url: string, targets: TraceTarget[]) =>
  targets.some((target) => {
    try {
      if (typeof target === 'string')
        return new URL(target).origin === new URL(url).origin
      return url.search(target) >= 0
    } catch {
      return false
    }
  })

export const parseTraceTargets = (value: string | undefined) =>
  (value ?? '').split(/\s+/).filter((token) => /^https?:\/\/[^/]/.test(token))

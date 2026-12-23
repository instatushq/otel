export const SESSION_STORAGE_KEY = 'instatus.rum.session'
export const SESSION_IDLE_MS = 30 * 60 * 1000
export const SESSION_MAX_MS = 4 * 60 * 60 * 1000
export const VIEW_KEY = Symbol.for('instatus.otel.rum.view')

export type RumSession = {
  id: string
  start: number
  last: number
  sampled: boolean
  rate: number
}

export type SessionStore = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export type ResolvedSession = RumSession & { isNew: boolean }

export const randomId = (bytes = 16) => {
  const values = new Uint8Array(bytes)
  crypto.getRandomValues(values)
  return Array.from(values, (value) =>
    value.toString(16).padStart(2, '0')
  ).join('')
}

export const randomFraction = () =>
  crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

const isSession = (value: unknown): value is RumSession => {
  const session = value as RumSession | null
  return (
    !!session &&
    typeof session.id === 'string' &&
    !!session.id &&
    typeof session.start === 'number' &&
    typeof session.last === 'number' &&
    typeof session.sampled === 'boolean' &&
    typeof session.rate === 'number'
  )
}

let unsaved: string | undefined

const readSession = (store: SessionStore | undefined) => {
  try {
    const parsed: unknown = JSON.parse(
      unsaved ?? store?.getItem(SESSION_STORAGE_KEY) ?? 'null'
    )
    return isSession(parsed) ? parsed : null
  } catch {
    return null
  }
}

// A full or blocked store keeps the session in memory instead, so the page's
// later views still join it.
const writeSession = (store: SessionStore | undefined, session: RumSession) => {
  const value = JSON.stringify(session)
  try {
    store?.setItem(SESSION_STORAGE_KEY, value)
    unsaved = undefined
  } catch {
    unsaved = value
  }
}

export const isSessionLive = (session: RumSession, now: number) =>
  now - session.last <= SESSION_IDLE_MS && now - session.start <= SESSION_MAX_MS

// The errors entry reads these without starting a session, so an error links to the visit it happened in.
export const liveSessionId = (store: SessionStore | undefined, now: number) => {
  const session = readSession(store)
  return session && isSessionLive(session, now) ? session.id : undefined
}

type ViewCarrier = Record<symbol, string | undefined>

export const publishView = (viewId: string) => {
  ;(globalThis as unknown as ViewCarrier)[VIEW_KEY] = viewId
}

export const currentViewId = () =>
  (globalThis as unknown as ViewCarrier)[VIEW_KEY]

// Local hosts and URLs with ?instatus_check are always measured, so someone
// checking an install sees their visit arrive whatever the sample rate.
// A page restored from the back-forward cache is a new visit to it, and
// web-vitals restarts its measurements from that moment.
export const onRestore = (start: (at: number) => void) =>
  window.addEventListener?.('pageshow', (event) => {
    if (event.persisted) start(event.timeStamp)
  })

export const sessionRate = (
  rate: number,
  { hostname, search }: { hostname: string; search: string } = location
) =>
  /^(localhost|127\.0\.0\.1)$/.test(hostname) ||
  search.includes('instatus_check')
    ? 1
    : rate

// Sampling is decided once, when the session starts, so a visit is sent whole
// or not at all; only a rate of 1 turns a skipped session back on. The session
// keeps the rate it was sampled at, so later views are weighted by that rate.
export const resolveSession = ({
  store,
  now,
  sampleRate,
  random = randomFraction,
  newId = randomId
}: {
  store: SessionStore | undefined
  now: number
  sampleRate: number
  random?: () => number
  newId?: () => string
}): ResolvedSession => {
  const stored = readSession(store)
  if (stored && isSessionLive(stored, now)) {
    const forced = !stored.sampled && sampleRate >= 1
    const session = forced
      ? { ...stored, last: now, sampled: true, rate: 1 }
      : { ...stored, last: now }
    writeSession(store, session)
    return { ...session, isNew: false }
  }
  const session = {
    id: newId(),
    start: now,
    last: now,
    sampled: random() < sampleRate,
    rate: sampleRate
  }
  writeSession(store, session)
  return { ...session, isNew: true }
}

const memory = new Map<string, string>()

const memoryStore: SessionStore = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value)
  }
}

// Storage can be blocked (privacy modes, sandboxed frames); the page then keeps one session in memory.
export const sessionStore = (): SessionStore => {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage
  } catch {
    return memoryStore
  }
  return memoryStore
}

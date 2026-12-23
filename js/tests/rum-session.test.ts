import { describe, expect, it } from 'vitest'
import {
  SESSION_IDLE_MS,
  SESSION_MAX_MS,
  SESSION_STORAGE_KEY,
  randomId,
  resolveSession,
  sessionRate,
  sessionStore,
  type SessionStore
} from '../src/browser/rum/session'

const memoryStore = (initial?: unknown) => {
  const items = new Map<string, string>()
  if (initial !== undefined) {
    items.set(SESSION_STORAGE_KEY, JSON.stringify(initial))
  }
  const store: SessionStore = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    }
  }
  return { store, items }
}

const NOW = 1_763_600_000_000

describe('resolveSession', () => {
  it('starts a session, decides sampling once and stores it', () => {
    const { store, items } = memoryStore()
    const session = resolveSession({
      store,
      now: NOW,
      sampleRate: 0.5,
      random: () => 0.2,
      newId: () => 'abc'
    })
    expect(session).toEqual({
      id: 'abc',
      start: NOW,
      last: NOW,
      sampled: true,
      rate: 0.5,
      isNew: true
    })
    expect(JSON.parse(items.get(SESSION_STORAGE_KEY) ?? '')).toEqual({
      id: 'abc',
      start: NOW,
      last: NOW,
      sampled: true,
      rate: 0.5
    })
  })

  it('leaves a session unsampled when the draw is above the rate', () => {
    const { store } = memoryStore()
    const session = resolveSession({
      store,
      now: NOW,
      sampleRate: 0.1,
      random: () => 0.5
    })
    expect(session.sampled).toBe(false)
  })

  it('keeps the stored decision for the rest of the session', () => {
    const { store } = memoryStore({
      id: 'kept',
      start: NOW - 1000,
      last: NOW - 1000,
      sampled: false,
      rate: 0.1
    })
    const session = resolveSession({
      store,
      now: NOW,
      sampleRate: 0.5,
      random: () => 0
    })
    expect(session).toMatchObject({ id: 'kept', sampled: false, isNew: false })
    expect(session.last).toBe(NOW)
  })

  it('turns a skipped session on when every visit should be measured', () => {
    const { store } = memoryStore({
      id: 'kept',
      start: NOW - 1000,
      last: NOW - 1000,
      sampled: false,
      rate: 0.1
    })
    expect(
      resolveSession({ store, now: NOW, sampleRate: 1, random: () => 0.99 })
    ).toMatchObject({ id: 'kept', sampled: true, rate: 1, isNew: false })
  })

  it('keeps the rate a session was sampled at for later views', () => {
    const { store } = memoryStore({
      id: 'checked',
      start: NOW - 1000,
      last: NOW - 1000,
      sampled: true,
      rate: 1
    })
    expect(resolveSession({ store, now: NOW, sampleRate: 0.1 })).toMatchObject({
      id: 'checked',
      sampled: true,
      rate: 1
    })
  })

  it('keeps the session in memory when storage is full', () => {
    const full: SessionStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      }
    }
    const ids = ['first', 'second']
    const first = resolveSession({
      store: full,
      now: NOW,
      sampleRate: 1,
      newId: () => ids.shift() ?? ''
    })
    const later = resolveSession({
      store: full,
      now: NOW + 1000,
      sampleRate: 1,
      newId: () => ids.shift() ?? ''
    })
    expect(later).toMatchObject({ id: first.id, isNew: false })

    const { store, items } = memoryStore()
    resolveSession({ store, now: NOW + 2000, sampleRate: 1 })
    expect(JSON.parse(items.get(SESSION_STORAGE_KEY) ?? 'null')).toMatchObject({
      id: first.id
    })
  })

  it('keeps one session in memory when storage is unavailable', () => {
    const store = sessionStore()
    const first = resolveSession({ store, now: NOW, sampleRate: 1 })
    expect(
      resolveSession({ store, now: NOW + 1000, sampleRate: 1 })
    ).toMatchObject({ id: first.id, isNew: false })
  })

  it('starts over when a stored session has no rate', () => {
    const { store } = memoryStore({
      id: 'old',
      start: NOW - 1000,
      last: NOW - 1000,
      sampled: true
    })
    expect(
      resolveSession({ store, now: NOW, sampleRate: 0.1, newId: () => 'new' })
    ).toMatchObject({ id: 'new', isNew: true, rate: 0.1 })
  })

  it('ends a session after 30 minutes idle', () => {
    const { store } = memoryStore({
      id: 'old',
      start: NOW - SESSION_IDLE_MS - 2,
      last: NOW - SESSION_IDLE_MS - 1,
      sampled: true,
      rate: 1
    })
    const session = resolveSession({
      store,
      now: NOW,
      sampleRate: 1,
      newId: () => 'new'
    })
    expect(session).toMatchObject({ id: 'new', isNew: true })
  })

  it('ends a session after 4 hours in total', () => {
    const { store } = memoryStore({
      id: 'old',
      start: NOW - SESSION_MAX_MS - 1,
      last: NOW - 1000,
      sampled: true,
      rate: 1
    })
    const session = resolveSession({
      store,
      now: NOW,
      sampleRate: 1,
      newId: () => 'new'
    })
    expect(session.id).toBe('new')
  })

  it('replaces malformed stored values', () => {
    const { store, items } = memoryStore()
    items.set(SESSION_STORAGE_KEY, '{broken')
    expect(
      resolveSession({ store, now: NOW, sampleRate: 1, newId: () => 'new' })
        .isNew
    ).toBe(true)
  })

  it('still works when storage throws', () => {
    const store: SessionStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      }
    }
    expect(
      resolveSession({ store, now: NOW, sampleRate: 1, newId: () => 'new' })
    ).toMatchObject({ id: 'new', sampled: true })
  })
})

describe('randomId', () => {
  it('returns lowercase hex of the requested byte length', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{32}$/)
    expect(randomId(8)).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe('sessionRate', () => {
  it('measures local hosts and URLs marked for a setup check', () => {
    expect(sessionRate(0.1, { hostname: 'localhost', search: '' })).toBe(1)
    expect(sessionRate(0.1, { hostname: '127.0.0.1', search: '' })).toBe(1)
    expect(
      sessionRate(0.1, { hostname: 'acme.com', search: '?instatus_check' })
    ).toBe(1)
    expect(
      sessionRate(0.1, {
        hostname: 'acme.com',
        search: '?a=1&instatus_check=1'
      })
    ).toBe(1)
  })

  it('leaves real traffic to the sample rate', () => {
    expect(sessionRate(0.1, { hostname: 'acme.com', search: '' })).toBe(0.1)
    expect(
      sessionRate(0.1, { hostname: 'localhost.acme.com', search: '?q=1' })
    ).toBe(0.1)
  })
})

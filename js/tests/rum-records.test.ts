import { describe, expect, it } from 'vitest'
import type { MetricWithAttribution } from 'web-vitals/attribution'
import {
  MAX_SELECTOR_LENGTH,
  bareUrl,
  clampRate,
  cleanRoute,
  pageViewRecord,
  requestRecord,
  trimSelector,
  webVitalRecord,
  type RumView
} from '../src/browser/rum/records'
import { vitalOf } from '../src/browser/rum/vitals'

const view: RumView = {
  sessionId: 's1',
  viewId: 'v1',
  domain: 'shop.example.com',
  path: '/checkout?token=secret#pay',
  route: '/checkout',
  sampleRate: 0.5
}

const AT = 1_763_600_000_000

describe('pageViewRecord', () => {
  it('builds a page view without query, hash or full referrer', () => {
    expect(
      pageViewRecord(
        view,
        {
          referrer: 'https://www.google.com/search?q=private',
          effectiveType: '4g',
          sessionStart: true
        },
        AT
      )
    ).toEqual({
      timestampMs: AT,
      severityNumber: 9,
      severityText: 'INFO',
      body: 'browser.page_view',
      attributes: {
        'event.name': 'browser.page_view',
        'session.id': 's1',
        'instatus.view_id': 'v1',
        'url.domain': 'shop.example.com',
        'url.path': '/checkout',
        'instatus.sample_rate': 0.5,
        'instatus.route': '/checkout',
        'browser.referrer_host': 'www.google.com',
        'network.connection.effective_type': '4g',
        'instatus.session_start': true
      }
    })
  })

  it('omits an empty referrer and route', () => {
    const record = pageViewRecord(
      { ...view, route: undefined },
      { referrer: '', sessionStart: false },
      AT
    )
    expect(record.attributes).not.toHaveProperty('browser.referrer_host')
    expect(record.attributes).not.toHaveProperty('instatus.route')
    expect(record.attributes['instatus.session_start']).toBe(false)
  })
})

describe('webVitalRecord', () => {
  it('adds the vital, its attribution and the view attributes', () => {
    const record = webVitalRecord(
      view,
      {
        name: 'LCP',
        value: 3120.5,
        attribution: {
          target: 'main>img.hero',
          url: 'https://cdn.example.com/hero.jpg',
          size: 480000,
          phases: { ttfb: 300, load_delay: 100, load_duration: 2500 }
        }
      },
      AT
    )
    expect(record.body).toBe('browser.web_vital')
    expect(record.attributes).toMatchObject({
      'event.name': 'browser.web_vital',
      'session.id': 's1',
      'instatus.view_id': 'v1',
      'url.path': '/checkout',
      'browser.web_vital.name': 'LCP',
      'browser.web_vital.value': 3120.5,
      'browser.web_vital.target': 'main>img.hero',
      'browser.web_vital.url': 'https://cdn.example.com/hero.jpg',
      'browser.web_vital.size': 480000,
      'browser.web_vital.phase.ttfb': 300,
      'browser.web_vital.phase.load_delay': 100,
      'browser.web_vital.phase.load_duration': 2500
    })
  })

  it('drops missing and non-finite attribution values', () => {
    const record = webVitalRecord(
      view,
      {
        name: 'CLS',
        value: 0.04,
        attribution: { phases: { shift_time: NaN } }
      },
      AT
    )
    expect(Object.keys(record.attributes)).not.toContain(
      'browser.web_vital.phase.shift_time'
    )
    expect(Object.keys(record.attributes)).not.toContain(
      'browser.web_vital.target'
    )
  })
})

describe('trimSelector', () => {
  it('keeps short selectors', () => {
    expect(trimSelector(' img.hero ')).toBe('img.hero')
    expect(trimSelector('')).toBeUndefined()
  })

  it('keeps the most specific end of a long selector', () => {
    const parts = Array.from({ length: 20 }, (_, index) => `div.level-${index}`)
    const trimmed = trimSelector(parts.join('>')) ?? ''
    expect(trimmed.length).toBeLessThanOrEqual(MAX_SELECTOR_LENGTH)
    expect(trimmed.endsWith('div.level-19')).toBe(true)
    expect(trimmed.startsWith('div.level-')).toBe(true)
  })

  it('cuts one long part to the limit', () => {
    expect(trimSelector('x'.repeat(250))).toHaveLength(MAX_SELECTOR_LENGTH)
  })
})

describe('bareUrl', () => {
  it('strips the query and hash and resolves relative URLs', () => {
    expect(bareUrl('/img/a.png?sig=1#x', 'https://shop.example.com/p')).toBe(
      'https://shop.example.com/img/a.png'
    )
  })

  it('refuses non-http URLs', () => {
    expect(bareUrl('data:image/png;base64,AAAA', 'https://a.com')).toBe(
      undefined
    )
    expect(bareUrl(undefined, 'https://a.com')).toBeUndefined()
  })
})

describe('cleanRoute and clampRate', () => {
  it('accepts short route names only', () => {
    expect(cleanRoute(' /products/:id ')).toBe('/products/:id')
    expect(cleanRoute(42)).toBeUndefined()
    expect(cleanRoute('x'.repeat(201))).toBeUndefined()
  })

  it('rounds the sample rate down to one ingest weights by, defaulting to 1', () => {
    expect(clampRate(undefined)).toBe(1)
    expect(clampRate('0.25')).toBe(0.25)
    expect(clampRate(0.2)).toBe(0.1)
    expect(clampRate(0.7)).toBe(0.5)
    expect(clampRate(0.05)).toBe(0.1)
    expect(clampRate(3)).toBe(1)
    expect(clampRate(-1)).toBe(0)
    expect(clampRate('abc')).toBe(1)
  })
})

describe('vitalOf', () => {
  const page = 'https://shop.example.com/checkout'

  it('maps LCP attribution to phases', () => {
    const metric = {
      name: 'LCP',
      value: 4200,
      attribution: {
        target: 'img.hero',
        url: 'https://cdn.example.com/hero.jpg?w=800',
        timeToFirstByte: 400,
        resourceLoadDelay: 200,
        resourceLoadDuration: 3000,
        elementRenderDelay: 600,
        lcpEntry: { size: 120000 }
      }
    } as unknown as MetricWithAttribution
    expect(vitalOf(metric, page, 0)).toEqual({
      name: 'LCP',
      value: 4200,
      attribution: {
        target: 'img.hero',
        url: 'https://cdn.example.com/hero.jpg',
        size: 120000,
        phases: {
          ttfb: 400,
          load_delay: 200,
          load_duration: 3000,
          render_delay: 600
        }
      }
    })
  })

  it('maps INP attribution with the slowest script', () => {
    const metric = {
      name: 'INP',
      value: 320,
      attribution: {
        interactionTarget: 'button.pay',
        interactionType: 'pointer',
        inputDelay: 20,
        processingDuration: 250,
        presentationDelay: 50,
        interactionTime: 1500,
        longestScript: {
          entry: { sourceURL: 'https://shop.example.com/app.js?v=3' }
        }
      }
    } as unknown as MetricWithAttribution
    expect(vitalOf(metric, page, 0).attribution).toEqual({
      target: 'button.pay',
      url: 'https://shop.example.com/app.js',
      interactionType: 'pointer',
      phases: {
        input_delay: 20,
        processing: 250,
        presentation: 50,
        start: 1500
      }
    })
  })

  it('maps CLS attribution and leaves TTFB plain', () => {
    const cls = {
      name: 'CLS',
      value: 0.2,
      attribution: { largestShiftTarget: 'div.banner', largestShiftTime: 900 }
    } as unknown as MetricWithAttribution
    expect(vitalOf(cls, page, 0).attribution).toEqual({
      target: 'div.banner',
      phases: { shift_time: 900 }
    })
    expect(vitalOf(cls, page, 600).attribution?.phases).toEqual({
      shift_time: 300
    })
    const ttfb = {
      name: 'TTFB',
      value: 500,
      attribution: {}
    } as unknown as MetricWithAttribution
    expect(vitalOf(ttfb, page, 0)).toEqual({
      name: 'TTFB',
      value: 500,
      attribution: undefined
    })
  })
})

describe('requestRecord', () => {
  it('names the event by kind and keeps the view attributes', () => {
    const resource = requestRecord(
      view,
      'resource',
      { 'url.full': 'https://cdn.example.com/a.js' },
      AT
    )
    expect(resource).toEqual({
      timestampMs: AT,
      severityNumber: 9,
      severityText: 'INFO',
      body: 'browser.resource',
      attributes: {
        'event.name': 'browser.resource',
        'session.id': 's1',
        'instatus.view_id': 'v1',
        'url.domain': 'shop.example.com',
        'url.path': '/checkout',
        'instatus.sample_rate': 0.5,
        'instatus.route': '/checkout',
        'url.full': 'https://cdn.example.com/a.js'
      }
    })
    expect(requestRecord(view, 'request', {}, AT).body).toBe('browser.request')
  })
})

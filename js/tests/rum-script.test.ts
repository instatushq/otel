import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  RUM_SCRIPT_TARGET,
  renderRumScriptModule
} from '../scripts/build-rum-script.mjs'
import { readScriptSetup } from '../src/browser/rum/script-options'

const KEY = 'ib_Q2x8fT1mVb7cR4kZp0aLwE9s'
const SRC = 'https://api.instatus.com/rum.js'
const PAGE = 'https://shop.example.com/checkout'

describe('readScriptSetup', () => {
  it('needs a key', () => {
    expect(readScriptSetup({ service: 'web' }, SRC, PAGE)).toBeNull()
  })

  it('sends to the script origin and loads browser.js with the same key', () => {
    expect(
      readScriptSetup(
        { key: KEY, service: 'web', sampleRate: '0.25' },
        SRC,
        PAGE
      )
    ).toEqual({
      options: {
        logsEndpoint: `https://api.instatus.com/v1/browser/${KEY}/v1/logs`,
        serviceName: 'web',
        sessionSampleRate: 0.25
      },
      errorsScript: {
        src: 'https://api.instatus.com/browser.js',
        data: { key: KEY, service: 'web' }
      }
    })
  })

  it('skips errors when data-errors is off', () => {
    expect(
      readScriptSetup({ key: KEY, errors: 'off' }, SRC, PAGE)?.errorsScript
    ).toBeNull()
  })

  it('points both scripts at a custom endpoint', () => {
    const setup = readScriptSetup(
      { key: KEY, endpoint: 'https://intake.example.com/' },
      SRC,
      PAGE
    )
    expect(setup?.options.logsEndpoint).toBe(
      `https://intake.example.com/v1/browser/${KEY}/v1/logs`
    )
    expect(setup?.errorsScript?.data.endpoint).toBe(
      `https://intake.example.com/v1/browser/${KEY}`
    )
  })

  it('ignores an endpoint that is not http', () => {
    expect(
      readScriptSetup({ key: KEY, endpoint: 'javascript:alert(1)' }, SRC, PAGE)
        ?.options.logsEndpoint
    ).toBe(`https://api.instatus.com/v1/browser/${KEY}/v1/logs`)
  })

  it('reads trace targets and turns request capture off', () => {
    expect(
      readScriptSetup(
        {
          key: KEY,
          traceTargets: 'https://api.shop.example.com https://x.test/a junk',
          requests: 'off'
        },
        SRC,
        PAGE
      )?.options
    ).toMatchObject({
      tracePropagationTargets: [
        'https://api.shop.example.com',
        'https://x.test/a'
      ],
      captureRequests: false
    })
  })

  it('captures requests and propagates nowhere by default', () => {
    const options = readScriptSetup({ key: KEY }, SRC, PAGE)?.options
    expect(options?.captureRequests).toBeUndefined()
    expect(options?.tracePropagationTargets).toBeUndefined()
  })

  it('defaults an invalid sample rate to every session', () => {
    expect(
      readScriptSetup({ key: KEY, sampleRate: 'half' }, SRC, PAGE)?.options
        .sessionSampleRate
    ).toBe(1)
  })
})

describe('generated backend rum.js', () => {
  it.runIf(existsSync(RUM_SCRIPT_TARGET))(
    'matches a fresh build (run yarn build:rum-script)',
    async () => {
      expect(readFileSync(RUM_SCRIPT_TARGET, 'utf8')).toBe(
        await renderRumScriptModule()
      )
    }
  )
})

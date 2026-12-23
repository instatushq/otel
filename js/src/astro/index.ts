import type { RealUsersOptions } from '../browser/rum/start'
import type { TraceTarget } from '../browser/rum/traceparent'
import type { AstroClientSetup } from './client'
import { astroRoutes, type AstroResolvedRouteLike } from './route'

type VitePlugin = {
  name: string
  resolveId: (id: string) => string | null
  load: (id: string) => string | null
}

type ConfigSetup = {
  config: { base: string }
  updateConfig: (config: { vite: { plugins: VitePlugin[] } }) => unknown
  injectScript: (stage: 'page', content: string) => void
}

const SCRIPT_ID = 'virtual:instatus-otel/real-users'

const targetSource = (target: TraceTarget) =>
  target instanceof RegExp
    ? `new RegExp(${JSON.stringify(target.source)}, ${JSON.stringify(target.flags)})`
    : JSON.stringify(target)

// JSON turns a RegExp into {}, so trace targets are written out as code.
export const clientScript = (setup: AstroClientSetup) => {
  const { tracePropagationTargets, ...options } = setup.options
  const lines = [
    `import { start } from '@instatus/otel/astro/client'`,
    `const setup = ${JSON.stringify({ ...setup, options })}`
  ]
  if (tracePropagationTargets) {
    lines.push(
      `setup.options.tracePropagationTargets = [${tracePropagationTargets.map(targetSource).join(', ')}]`
    )
  }
  lines.push('start(setup)')
  return lines.join('\n')
}
const RESOLVED_SCRIPT_ID = `\0${SCRIPT_ID}`

// The route list only exists after Astro resolves routes, so the page script
// is a virtual module rendered when Vite loads it.
export const realUsers = (options: RealUsersOptions) => {
  const setup: AstroClientSetup = { options, base: '/', routes: [] }
  const plugin: VitePlugin = {
    name: '@instatus/otel/astro',
    resolveId: (id: string) => (id === SCRIPT_ID ? RESOLVED_SCRIPT_ID : null),
    load: (id: string) => {
      if (id !== RESOLVED_SCRIPT_ID) return null
      return clientScript(setup)
    }
  }
  return {
    name: '@instatus/otel/astro',
    hooks: {
      'astro:config:setup': ({
        config,
        updateConfig,
        injectScript
      }: ConfigSetup) => {
        setup.base = config.base
        updateConfig({ vite: { plugins: [plugin] } })
        injectScript('page', `import '${SCRIPT_ID}'`)
      },
      'astro:routes:resolved': ({
        routes
      }: {
        routes: readonly AstroResolvedRouteLike[]
      }) => {
        setup.routes = astroRoutes(routes)
      }
    }
  }
}

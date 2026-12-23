import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { RealUsersOptions } from '../browser/rum/start'

type NuxtLike = {
  options: {
    instatus?: RealUsersOptions
    runtimeConfig: { public: Record<string, unknown> }
    plugins: unknown[]
    build: { transpile: unknown[] }
  }
}

const PLUGIN = fileURLToPath(new URL('./nuxt-plugin.js', import.meta.url))

// The key goes into public runtime config, so NUXT_PUBLIC_INSTATUS_BROWSER_KEY
// can set it per environment without a rebuild.
const realUsers = (inlineOptions: RealUsersOptions, nuxt: NuxtLike) => {
  const configured = nuxt.options.runtimeConfig.public.instatus as
    | RealUsersOptions
    | undefined
  nuxt.options.runtimeConfig.public.instatus = {
    browserKey: '',
    release: '',
    ...nuxt.options.instatus,
    ...inlineOptions,
    ...configured
  }
  nuxt.options.build.transpile.push(dirname(PLUGIN))
  nuxt.options.plugins.push({ src: PLUGIN, mode: 'client' })
}

realUsers.getMeta = async () => ({
  name: '@instatus/otel/nuxt',
  configKey: 'instatus'
})

export default realUsers

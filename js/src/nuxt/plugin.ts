import { defineNuxtPlugin } from '#app'
import { routeTracker, type RealUsersOptions } from '../browser/rum/start'
import { trackVueRouter, type VueRouterLike } from '../vue'

type NuxtAppLike = {
  $config: { public: { instatus?: RealUsersOptions } }
  $router?: VueRouterLike
}

export default defineNuxtPlugin((nuxtApp: NuxtAppLike) => {
  const options = nuxtApp.$config.public.instatus ?? {}
  if (nuxtApp.$router) trackVueRouter(nuxtApp.$router, { ...options, framework: 'nuxt' })
  else routeTracker({ ...options, framework: 'nuxt' })(undefined)
})

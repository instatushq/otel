import { routeTracker, type RealUsersOptions } from '../browser/rum/start'
import { vueRoute, type VueRouteLike } from './route'

export type VueRouterLike = {
  currentRoute: { value: VueRouteLike }
  isReady: () => Promise<unknown>
  afterEach: (
    guard: (to: VueRouteLike, from: VueRouteLike, failure?: unknown) => void
  ) => unknown
}

export type RealUsersPluginOptions = RealUsersOptions & {
  router: VueRouterLike
}

export const trackVueRouter = (
  router: VueRouterLike,
  options: RealUsersOptions
) => {
  if (typeof window === 'undefined') return
  const track = routeTracker({ framework: 'vue', ...options })
  let ready = false
  router.afterEach((to, _from, failure) => {
    if (ready && !failure) track(vueRoute(to))
  })
  router.isReady().then(
    () => {
      ready = true
      track(vueRoute(router.currentRoute.value))
    },
    () => {}
  )
}

export const realUsers = {
  install: (_app: unknown, { router, ...options }: RealUsersPluginOptions) =>
    trackVueRouter(router, options)
}

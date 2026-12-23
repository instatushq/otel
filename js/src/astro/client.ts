import { init } from '../browser/rum'
import type { RealUsersOptions } from '../browser/rum/start'
import { astroRoute, type AstroRoute } from './route'

export type AstroClientSetup = {
  options: RealUsersOptions
  base: string
  routes: AstroRoute[]
}

// Routes come from the URL, so the history-driven init() reads the new page's
// route even with view transitions.
export const start = ({ options, base, routes }: AstroClientSetup) =>
  init({
    ...options,
    framework: 'astro',
    routeName: () => astroRoute(routes, base, location.pathname)
  })

import { routeTracker, type RealUsersOptions } from '../browser/rum/start'
import { svelteKitRoute, type SvelteNavigationLike } from './route'

export const realUsers = (options: RealUsersOptions) => {
  const track = routeTracker({ ...options, framework: 'sveltekit' })
  return (navigation: SvelteNavigationLike) => track(svelteKitRoute(navigation))
}

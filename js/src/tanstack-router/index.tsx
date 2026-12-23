import { useMatches } from '@tanstack/react-router'
import type { RealUsersOptions } from '../browser/rum/start'
import { useRouteTracker } from '../react/use-route-tracker'
import { tanStackRoute } from './route'

export type RealUsersProps = RealUsersOptions

export const RealUsers = (props: RealUsersProps) => {
  const matches = useMatches()
  const leaf = matches[matches.length - 1]
  useRouteTracker({ ...props, framework: 'react' }, tanStackRoute(matches), leaf?.pathname)
  return null
}

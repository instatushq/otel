import { useEffect, useState } from 'react'
import { routeTracker, type RealUsersOptions } from '../browser/rum/start'

export const useRouteTracker = (
  options: RealUsersOptions,
  route: string | undefined,
  pathname: string | undefined
) => {
  const [track] = useState(() => routeTracker(options))
  useEffect(() => {
    track(route)
  }, [track, route, pathname])
}

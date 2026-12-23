import { useContext } from 'react'
import { UNSAFE_DataRouterStateContext, useLocation } from 'react-router'
import type { RealUsersOptions } from '../browser/rum/start'
import { useRouteTracker } from '../react/use-route-tracker'
import { reactRouterRoute } from './route'

export type RealUsersProps = RealUsersOptions

// useMatches() throws outside a data router and carries no path patterns, so
// the matches come from the router state, which <BrowserRouter> leaves empty.
export const RealUsers = (props: RealUsersProps) => {
  const state = useContext(UNSAFE_DataRouterStateContext)
  const { pathname } = useLocation()
  useRouteTracker({ ...props, framework: 'react' }, reactRouterRoute(state?.matches), pathname)
  return null
}

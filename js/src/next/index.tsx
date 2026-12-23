import { useRouter } from 'next/compat/router'
import { useParams, usePathname } from 'next/navigation'
import { Suspense } from 'react'
import type { RealUsersOptions } from '../browser/rum/start'
import { useRouteTracker } from '../react/use-route-tracker'
import { nextAppRoute, type NextParams } from './route'

export type RealUsersProps = RealUsersOptions

const Tracker = (props: RealUsersProps) => {
  const pagesRouter = useRouter()
  const pathname = usePathname()
  const params = useParams<NextParams>()
  const route = pagesRouter?.pathname ?? nextAppRoute(pathname, params)
  useRouteTracker({ ...props, framework: 'next' }, route, pagesRouter?.asPath ?? pathname)
  return null
}

// The navigation hooks suspend while a dynamic route prerenders, so the
// tracker keeps that to itself instead of the layout it sits in.
export const RealUsers = (props: RealUsersProps) => (
  <Suspense fallback={null}>
    <Tracker {...props} />
  </Suspense>
)

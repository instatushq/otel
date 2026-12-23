import { trimTrailingSlash } from '../browser/rum/route-path'

export type RouteMatchLike = {
  pathname: string
  route: { path?: string }
}

// A router with no match for the URL short-circuits to one match with an
// empty pathname; that view has no route rather than the root's.
export const reactRouterRoute = (
  matches: RouteMatchLike[] | null | undefined
) => {
  if (!matches?.length) return undefined
  if (!matches[matches.length - 1].pathname) return undefined
  let route = ''
  for (const { route: matched } of matches) {
    if (!matched.path) continue
    if (matched.path.startsWith('/')) route = matched.path
    else route = `${route}/${matched.path}`
  }
  return trimTrailingSlash(`/${route}`.replace(/\/{2,}/g, '/'))
}

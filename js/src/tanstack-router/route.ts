import { trimTrailingSlash } from '../browser/rum/route-path'

export type TanStackMatchLike = {
  fullPath?: string
  pathname: string
  status: string
}

export const tanStackRoute = (
  matches: readonly TanStackMatchLike[] | null | undefined
) => {
  const leaf = matches?.[matches.length - 1]
  if (!leaf?.fullPath || leaf.status === 'notFound') return undefined
  return trimTrailingSlash(leaf.fullPath)
}

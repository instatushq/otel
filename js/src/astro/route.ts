export type AstroRoute = [source: string, flags: string, pattern: string]

export type AstroResolvedRouteLike = {
  type: string
  origin?: string
  pattern: string
  patternRegex: RegExp
}

export const astroRoutes = (
  routes: readonly AstroResolvedRouteLike[]
): AstroRoute[] =>
  routes
    .filter((route) => route.type === 'page' && route.origin !== 'internal')
    .map((route) => [
      route.patternRegex.source,
      route.patternRegex.flags,
      route.pattern
    ])

const decode = (path: string) => {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

// Astro builds route patterns without the base, and with trailingSlash
// 'never' the base's own index is the empty path.
const pathsToTry = (pathname: string, base: string) => {
  const prefix = base.replace(/\/+$/, '')
  if (!prefix) return [pathname]
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return []
  const rest = pathname.slice(prefix.length)
  return rest ? [rest] : ['', '/']
}

export const astroRoute = (
  routes: readonly AstroRoute[],
  base: string,
  pathname: string
) => {
  const paths = pathsToTry(decode(pathname), base)
  for (const [source, flags, pattern] of routes) {
    const regex = new RegExp(source, flags)
    if (paths.some((path) => regex.test(path))) return pattern
  }
  return undefined
}

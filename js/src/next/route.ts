type ParamValue = string | string[] | undefined

export type NextParams = Record<string, ParamValue>

const decode = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const lastRunOf = (segments: string[], taken: boolean[], run: string[]) => {
  for (let start = segments.length - run.length; start > 0; start--) {
    const fits = run.every(
      (part, index) => !taken[start + index] && segments[start + index] === part
    )
    if (fits) return start
  }
  return -1
}

// The App Router only exposes the URL and its params, so the route is rebuilt
// by putting each param's name back where its value sits, from the end, the
// way the folders are named: /blog/[slug], /docs/[...path].
export const nextAppRoute = (
  pathname: string | null | undefined,
  params: NextParams | null | undefined
) => {
  if (!pathname) return undefined
  const segments = pathname.split('/').map(decode)
  const taken = segments.map(() => false)
  for (const [name, value] of Object.entries(params ?? {}).reverse()) {
    if (value === undefined) continue
    const isCatchAll = Array.isArray(value)
    const run = (isCatchAll ? value : [value]).map(decode)
    if (!run.length || run.includes('')) continue
    const start = lastRunOf(segments, taken, run)
    if (start < 0) continue
    const placeholder = isCatchAll ? `[...${name}]` : `[${name}]`
    segments.splice(start, run.length, placeholder)
    taken.splice(start, run.length, true)
  }
  return segments.join('/') || '/'
}

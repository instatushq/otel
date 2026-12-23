export type SvelteNavigationLike = {
  to: { route: { id: string | null } } | null
}

// Route ids carry layout groups and param matchers that aren't in the URL:
// /(shop)/items/[id=integer] is shown as /items/[id].
export const svelteKitRoute = (navigation: SvelteNavigationLike) => {
  const id = navigation.to?.route.id
  if (!id) return undefined
  const route = id
    .split('/')
    .filter((segment) => !/^\(.+\)$/.test(segment))
    .join('/')
    .replace(/=\w+\]/g, ']')
  return route || '/'
}

export type VueRouteLike = { matched: readonly { path: string }[] }

// Nuxt names its file routes /posts/:id() and /:slug(.*)*; the regex groups
// say nothing about the page, so only the param names stay.
export const vueRoute = (route: VueRouteLike) => {
  const leaf = route.matched[route.matched.length - 1]
  if (!leaf) return undefined
  return leaf.path.replace(/(:\w+)\([^)]*\)/g, '$1')
}

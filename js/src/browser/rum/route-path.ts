export const trimTrailingSlash = (path: string) => {
  if (path.length <= 1) return path
  return path.replace(/\/+$/, '') || '/'
}

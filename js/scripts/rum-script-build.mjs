// The hosted /rum.js is served as-is, so it is one self-contained ES2017 file.
export const RUM_SCRIPT_BUILD = {
  entryPoints: ['src/browser/rum/script-tag.ts'],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2017',
  legalComments: 'none'
}

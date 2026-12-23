import { build } from 'esbuild'
import { rm } from 'node:fs/promises'
import { RUM_SCRIPT_BUILD } from './rum-script-build.mjs'

const ENTRIES = {
  browser: 'src/browser/index.ts',
  'browser-tracing': 'src/tracing/index.ts',
  'browser-rum': 'src/browser/rum/index.ts',
  react: 'src/react/index.tsx',
  node: 'src/node/index.ts',
  'react-native': 'src/react-native/index.ts',
  vue: 'src/vue/index.ts',
  sveltekit: 'src/sveltekit/index.ts'
}

const ESM_ONLY_ENTRIES = {
  angular: 'src/angular/index.ts',
  astro: 'src/astro/index.ts',
  'astro-client': 'src/astro/client.ts',
  nuxt: 'src/nuxt/index.ts',
  'nuxt-plugin': 'src/nuxt/plugin.ts'
}

// Next reads 'use client' only at the top of the file it imports, and esbuild
// drops the directive when bundling, so these entries get it as a banner and
// stand alone rather than sharing chunks with server entries.
const CLIENT_COMPONENT_ENTRIES = {
  next: 'src/next/index.tsx',
  'react-router': 'src/react-router/index.tsx',
  'tanstack-router': 'src/tanstack-router/index.tsx'
}

const shared = {
  bundle: true,
  packages: 'external',
  platform: 'neutral',
  target: 'es2020',
  jsx: 'automatic',
  sourcemap: true,
  legalComments: 'inline',
  external: ['#app']
}

const clientComponent = { ...shared, banner: { js: "'use client';" } }

await rm('dist', { recursive: true, force: true })

// ESM entries share chunks, so the client exists once and each subpath
// carries only what it uses; CommonJS can't split, so each entry stands alone.
await Promise.all([
  build({
    ...shared,
    entryPoints: { ...ENTRIES, ...ESM_ONLY_ENTRIES },
    outdir: 'dist',
    format: 'esm',
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]'
  }),
  ...Object.entries(ENTRIES).map(([name, file]) =>
    build({
      ...shared,
      entryPoints: [file],
      outfile: `dist/${name}.cjs`,
      format: 'cjs'
    })
  ),
  ...Object.entries(CLIENT_COMPONENT_ENTRIES).flatMap(([name, file]) => [
    build({
      ...clientComponent,
      entryPoints: [file],
      outfile: `dist/${name}.js`,
      format: 'esm'
    }),
    build({
      ...clientComponent,
      entryPoints: [file],
      outfile: `dist/${name}.cjs`,
      format: 'cjs'
    })
  ]),
  build({ ...RUM_SCRIPT_BUILD, outfile: 'dist/rum.global.js' })
])

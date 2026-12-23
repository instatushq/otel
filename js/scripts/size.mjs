import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'

const LIMITS = [
  {
    name: 'errors (init + captureException)',
    contents: "export { init, captureException } from './src/browser/index.ts'",
    limitKb: 15
  },
  {
    name: 'errors (whole entry)',
    contents: "export * from './src/browser/index.ts'",
    limitKb: 15
  },
  {
    name: 'rum (whole entry)',
    contents: "export * from './src/browser/rum/index.ts'",
    limitKb: 10.3
  },
  ...[
    ['next', "export * from './src/next/index.tsx'"],
    ['react-router', "export * from './src/react-router/index.tsx'"],
    ['tanstack-router', "export * from './src/tanstack-router/index.tsx'"],
    ['vue', "export * from './src/vue/index.ts'"],
    ['nuxt plugin', "export { default } from './src/nuxt/plugin.ts'"],
    ['sveltekit', "export * from './src/sveltekit/index.ts'"],
    ['angular', "export * from './src/angular/index.ts'"],
    ['astro client', "export * from './src/astro/client.ts'"]
  ].map(([name, contents]) => ({
    name: `real users ${name} (whole entry)`,
    contents,
    limitKb: 11
  })),
  {
    name: 'tracing (whole entry)',
    contents: "export * from './src/tracing/index.ts'"
  }
]

const FRAMEWORKS = [
  '#app',
  '@angular/*',
  '@tanstack/react-router',
  'next',
  'next/*',
  'react',
  'react/*',
  'react-router'
]

let failed = false

for (const { name, contents, limitKb } of LIMITS) {
  const result = await build({
    stdin: { contents, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    minify: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    target: 'es2020',
    jsx: 'automatic',
    legalComments: 'none',
    external: FRAMEWORKS
  })
  const bytes = result.outputFiles[0].contents
  const gzippedKb = gzipSync(bytes).length / 1024
  const summary = `${name}: ${(bytes.length / 1024).toFixed(1)} KB minified, ${gzippedKb.toFixed(1)} KB gzipped`
  if (limitKb !== undefined && gzippedKb > limitKb) {
    failed = true
    console.error(`${summary}, over the ${limitKb} KB limit`)
  } else {
    console.log(
      limitKb === undefined ? summary : `${summary} (limit ${limitKb} KB)`
    )
  }
}

if (failed) process.exit(1)

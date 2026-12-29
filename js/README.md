# @instatus/otel

Error tracking for the web, Node, React Native, iOS and Android, built on
OpenTelemetry, with the Sentry SDK's API. Errors show up in [Instatus Errors](https://instatus.com/error-tracking)
with their stack, breadcrumbs, user and release, and mobile errors with the
devices and OS versions they hit.

- **OpenTelemetry underneath.** Errors are OTel log records and span events
  in the semantic conventions (`exception.type`, `exception.message`,
  `exception.stacktrace`). Any OTel instrumentation you add flows through it,
  and the `OTEL_*` environment variables work as usual.
- **Sentry on top.** `init`, `captureException`, `setUser`, `withScope`,
  `startSpan` and the rest take the same arguments as Sentry's, so moving
  over is an import swap.
- **Mobile through Sentry's SDKs.** React Native, iOS and Android report
  through Sentry's own mobile SDKs, which catch native crashes, pointed at
  Instatus. Errors stores them as the same OpenTelemetry records.
- **Import only what you use.** Each platform is its own entry point, and
  everything is a plain named export, so bundlers drop what you don't call.

| Import                           | For                                 | Size (min + gzip) |
| -------------------------------- | ----------------------------------- | ----------------- |
| `@instatus/otel/browser`         | Browser errors and breadcrumbs      | ~10 KB            |
| `@instatus/otel/browser/tracing` | Browser errors plus OTel web traces | ~30 KB            |
| `@instatus/otel/browser/rum`     | Page views, web vitals, requests    | ~10 KB            |
| `@instatus/otel/next` and others | The same, with routes from a router | ~10 KB            |
| `@instatus/otel/node`            | Node errors, traces, logs, metrics  | server only       |
| `@instatus/otel/react`           | `ErrorBoundary` for React           | tiny              |
| `@instatus/otel/react-native`    | React Native JS and native crashes  | Sentry's RN SDK   |

| Platform     | Use                                                                        |
| ------------ | -------------------------------------------------------------------------- |
| Browser      | [`@instatus/otel/browser`](#browser)                                       |
| Node         | [`@instatus/otel/node`](#node)                                             |
| React Native | [`@instatus/otel/react-native`](#react-native) with `@sentry/react-native` |
| iOS, macOS   | [the `Instatus` Swift package](#ios-macos-tvos-watchos-and-visionos)       |
| Android      | [sentry-android with the Instatus DSN](#android-sentry-android)            |

## Install

```bash
npm install @instatus/otel
```

For React Native, add `@sentry/react-native` too.

## Browser

```ts
import { init } from '@instatus/otel/browser'

init({
  dsn: 'https://<key>@api.instatus.com/sentry/1',
  release: 'web@1.4.0',
  environment: 'production'
})
```

The DSN is on the page's Errors setup screen. It holds the page's public
browser key, so it is safe to ship in your bundle; Instatus only takes
errors with it, from the origins you allow.

Uncaught errors, unhandled rejections and breadcrumbs (clicks, navigation,
`fetch`/XHR, `console.error`/`warn`) are recorded automatically.

## Real user monitoring

```ts
import { init } from '@instatus/otel/browser/rum'

init({
  browserKey: 'ib_…',
  serviceName: 'web',
  release: process.env.NEXT_PUBLIC_COMMIT_SHA,
  sessionSampleRate: 1,
  routeName: () => window.__route
})
```

Or with one tag, which also loads `browser.js` for errors unless
`data-errors="off"` is set:

```html
<script
  async
  src="https://api.instatus.com/rum.js"
  data-key="ib_…"
  data-service="web"
  data-sample-rate="0.5"
></script>
```

It records a page view on load and on every history route change, and LCP,
INP, CLS, TTFB and FCP with what caused them. `routeName` is optional; without
it Instatus groups paths into routes. `data-endpoint` sends to another origin.

It also records what each page waits for: the 20 slowest resources (images,
scripts, stylesheets, fonts) and the 30 slowest `fetch`/XHR requests per page
view, with their duration, size and connection phases from resource timing,
and the method of each request. `captureRequests: false` (or
`data-requests="off"`) turns this off.

To link a slow request to its backend trace, list your API origins in
`tracePropagationTargets` (or `data-trace-targets`, separated by spaces):

```ts
init({
  browserKey: 'ib_…',
  tracePropagationTargets: ['https://api.example.com', /\.example\.com\/api\//]
})
```

Requests to those origins get a W3C `traceparent` header and the trace id is
recorded. A string matches an origin exactly; a regular expression is tested
against the request's origin and path. Nothing gets the header by default.
The header makes cross-origin requests send a CORS preflight, so the API must
allow `traceparent` in `Access-Control-Allow-Headers`. A request that already
carries a `traceparent` keeps it, and its trace id is recorded. If you also
use `@instatus/otel/browser/tracing`, initialise it after real user monitoring
so its header is the one that is sent and recorded.

When real user monitoring runs on the page, errors from
`@instatus/otel/browser` carry its session and page view ids, so a visit shows
the errors it hit.

- **Sampling is per session.** A random id kept in `sessionStorage` (no
  cookies) ends after 30 minutes idle or 4 hours. Each session is measured
  whole or not at all, at `sessionSampleRate`: 1, 0.5, 0.25 or 0.1. Other
  values round down to one of these, so totals can be scaled back exactly.
- **What it never sends.** Query strings, hash fragments, form values or
  text, or the headers and bodies of requests. Elements are short CSS
  selectors (100 characters at most), and request URLs keep their origin and
  path.
- **Automated browsers.** Nothing is sent when `navigator.webdriver` is set.

### Frameworks

Each framework has its own entry that reads the route from its router, so
pages are grouped by route (`/blog/[slug]`) rather than by URL. They take the
same options as `init` except `routeName`, and count a page view after the
router has finished each navigation. Use one per page, not alongside `init` or
the script tag.

They need Next.js 14, React Router 6.4, TanStack Router 1, Vue Router 4, Nuxt
3, SvelteKit 2, Angular 19 or Astro 5 at least.

| Framework       | Import                           | Route from                          |
| --------------- | -------------------------------- | ----------------------------------- |
| Next.js         | `@instatus/otel/next`            | App Router params, Pages `pathname` |
| React Router    | `@instatus/otel/react-router`    | Matched route paths (data routers)  |
| TanStack Router | `@instatus/otel/tanstack-router` | The match's `fullPath`              |
| Vue             | `@instatus/otel/vue`             | `route.matched` (Vue Router)        |
| Nuxt            | `@instatus/otel/nuxt`            | `route.matched`                     |
| SvelteKit       | `@instatus/otel/sveltekit`       | `route.id`                          |
| Angular         | `@instatus/otel/angular`         | The activated `routeConfig.path`s   |
| Astro           | `@instatus/otel/astro`           | Astro's route patterns              |

Next.js, in the root layout (App Router) or `_app` (Pages Router):

```tsx
import { RealUsers } from '@instatus/otel/next'

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <RealUsers
          browserKey="ib_…"
          release={process.env.NEXT_PUBLIC_COMMIT_SHA}
        />
      </body>
    </html>
  )
}
```

React Router (data or framework mode) and TanStack Router, in the root route:

```tsx
import { Outlet } from 'react-router'
import { RealUsers } from '@instatus/otel/react-router'
// or: import { RealUsers } from '@instatus/otel/tanstack-router'

export default function Root() {
  return (
    <>
      <Outlet />
      <RealUsers browserKey="ib_…" />
    </>
  )
}
```

With `<BrowserRouter>` React Router keeps no route list, so views are counted
without a route and Instatus groups the paths.

Vue:

```ts
import { realUsers } from '@instatus/otel/vue'

app.use(router).use(realUsers, { router, browserKey: 'ib_…' })
```

Nuxt, in `nuxt.config.ts`; `NUXT_PUBLIC_INSTATUS_BROWSER_KEY` overrides the
key at runtime:

```ts
export default defineNuxtConfig({
  modules: ['@instatus/otel/nuxt'],
  instatus: { browserKey: 'ib_…' }
})
```

SvelteKit, in `src/routes/+layout.svelte`:

```svelte
<script>
  import { afterNavigate } from '$app/navigation'
  import { realUsers } from '@instatus/otel/sveltekit'

  afterNavigate(realUsers({ browserKey: 'ib_…' }))
</script>
```

Angular, in `app.config.ts`:

```ts
import { provideRealUsers } from '@instatus/otel/angular'

export const appConfig: ApplicationConfig = {
  providers: [provideRouter(routes), provideRealUsers({ browserKey: 'ib_…' })]
}
```

Astro, in `astro.config.mjs`:

```js
import { realUsers } from '@instatus/otel/astro'

export default defineConfig({
  integrations: [realUsers({ browserKey: 'ib_…' })]
})
```

## Node

```ts
import { init } from '@instatus/otel/node'

init({
  apiKey: process.env.INSTATUS_API_KEY,
  siteId: process.env.INSTATUS_SITE_ID,
  release: process.env.GIT_SHA
})
```

With an API key, errors, traces, logs and metrics go to
`https://otel.instatus.com`. With only a `dsn`, Node reports errors the way
the browser does.

Point it anywhere else with `endpoint`, or with the standard
`OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_HEADERS` variables.
`OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES` are read too. Add OTel
instrumentations as you would with the OTel SDK:

```ts
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { init } from '@instatus/otel/node'

init({ apiKey, siteId, instrumentations: [new HttpInstrumentation()] })
```

Uncaught exceptions are reported, flushed, and then the process exits with
code 1, as Node would. If your app has its own `uncaughtException`
listener, it decides instead.

## React Native

```bash
npm install @instatus/otel @sentry/react-native
```

```tsx
import { init, wrap } from '@instatus/otel/react-native'

init({ dsn: 'https://<key>@api.instatus.com/sentry/1' })

export default wrap(App)
```

On React Native, `@instatus/otel` wraps Sentry's React Native SDK instead of
running its own pipeline, because catching native crashes takes the native
SDKs that ship inside it (sentry-cocoa on iOS, sentry-android on Android).
JS errors, unhandled rejections and native crashes all reach the same DSN.
Expo works too; add `@sentry/react-native/expo` to your app config plugins
as Sentry's Expo guide says.

`init` takes Sentry's React Native options and changes a few defaults, since
Instatus keeps errors only:

- Session replay, profiling and user feedback are left out, even if the
  options or integrations for them are set.
- Release health sessions, screenshots and view hierarchies are off. Set
  `attachScreenshot` or `enableAutoSessionTracking` to turn them back on;
  Instatus doesn't store them yet.
- `tracesSampleRate` is unset, so no transactions are recorded.
- JS events and breadcrumbs get the same filters as the other entries
  (secrets, card numbers, URL credentials), after your own `beforeSend` and
  `beforeBreadcrumb`. Native crash reports are sent by sentry-cocoa and
  sentry-android without passing through JS, so they skip these filters.

The entry exports the same functions as `@instatus/otel/browser`
(`captureException`, `captureMessage`, `setUser`, `setTag`, `setContext`,
`addBreadcrumb`, `withScope`, `flush` and the rest), plus `wrap`,
`ErrorBoundary`, `withErrorBoundary`, `TouchEventBoundary` and
`nativeCrash`, all from Sentry. Import `ErrorBoundary` from here, not from
`@instatus/otel/react`, so it reports through the React Native SDK.

```tsx
import { captureException, ErrorBoundary } from '@instatus/otel/react-native'
;<ErrorBoundary fallback={<Text>Something went wrong.</Text>}>
  <Checkout />
</ErrorBoundary>
```

The release defaults to `<bundle id>@<version>+<build>`, and Errors names the
service after the bundle id. Pass `serviceName` to choose another.

### Source maps

Release bundles are minified, so upload the bundle and its source map for
each release. With Hermes, upload the composed map that
`@sentry/react-native`'s build scripts write next to the bundle.

```bash
tar -cz index.android.bundle index.android.bundle.map |
  curl --fail-with-body -X POST \
    "https://api.instatus.com/v1/<page id>/sourcemaps?release=com.acme.shop@2.4.0%2B118" \
    -H "Authorization: Bearer $INSTATUS_API_KEY" \
    -H "Content-Type: application/gzip" --data-binary @-
```

The bundle is `index.android.bundle` on Android and `main.jsbundle` on iOS.

## iOS and Android

Native apps run on Sentry's own SDKs with the Instatus DSN.

### iOS, macOS, tvOS, watchOS and visionOS

Add `https://github.com/instatushq/otel` with Swift Package Manager and pick
the `Instatus` library. It wraps sentry-cocoa 9 and starts it with the same
defaults and filters as this package:

```swift
import Instatus

@main
struct ShopApp: App {
  init() {
    Instatus.start(dsn: "https://<key>@api.instatus.com/sentry/1")
  }
}
```

Crashes, uncaught `NSException`s and app hangs are reported on the next
launch. Everything else is Sentry's API, which `import Instatus` brings in:
`SentrySDK.capture(error:)`, `SentrySDK.setUser(_:)` and the rest. Pass
`serviceName:` to name the service, and `configure:` to change Sentry's
options; session replay, profiling and user feedback stay off.

### Android (sentry-android)

```kotlin
// app/build.gradle.kts
dependencies {
  implementation("io.sentry:sentry-android:8.+")
}
```

```xml
<!-- AndroidManifest.xml, inside <application> -->
<meta-data android:name="io.sentry.dsn"
  android:value="https://<key>@api.instatus.com/sentry/1" />
<meta-data android:name="io.sentry.auto-session-tracking.enable"
  android:value="false" />
```

The SDK starts itself from the manifest and reports uncaught exceptions,
ANRs and NDK crashes. `Sentry.captureException(e)` and `Sentry.setUser(...)`
work as in Sentry's docs.

### What Errors shows

Native stacks keep each frame's binary, address and function, and the
issue's side panel lists the devices and OS versions it hits. Two things
need symbol files that Instatus doesn't take yet:

- **iOS release builds** strip symbols, so app frames show addresses until
  dSYM upload lands. Debug builds and system frames are named on the device.
- **Android builds with R8 or ProGuard** show obfuscated class and method
  names until mapping upload lands. Builds without minification are fine.

## Moving from Sentry

```diff
- import * as Sentry from '@sentry/browser'
+ import * as Sentry from '@instatus/otel/browser'
```

```diff
- import * as Sentry from '@sentry/react-native'
+ import * as Sentry from '@instatus/otel/react-native'
```

On iOS, swap `SentrySDK.start` for `Instatus.start(dsn:)`. On Android, keep
sentry-android and swap the DSN for your Instatus one.

Everything below keeps Sentry's signature. On the web and Node, the
differences are (React Native and native apps keep Sentry's event shape):

- `exception.values[0].stacktrace` in `beforeSend` is the runtime's stack
  text, which is what OpenTelemetry sends, not Sentry's parsed frames.
- Session replay, profiling and user feedback aren't included.
- Tags, contexts and extras become attributes: `setTag('plan', 'pro')` is
  `plan`, `setContext('cart', { items: 3 })` is `cart.items`, and
  `setExtra('id', 1)` is `extra.id`.
- `release` is `service.version`, `environment` is
  `deployment.environment.name`, and the user's id (or email, or username)
  is `enduser.id`.

## Options

| Option                | What it does                                              | Default             |
| --------------------- | --------------------------------------------------------- | ------------------- |
| `dsn`                 | Instatus DSN; errors go to the page it belongs to         |                     |
| `apiKey`, `siteId`    | Node only: send every signal to the Instatus collector    | `INSTATUS_*` env    |
| `endpoint`            | Node only: another OTLP/HTTP endpoint                     | `otel.instatus.com` |
| `logsEndpoint`        | Browser: any OTLP/HTTP logs endpoint instead of Instatus  |                     |
| `serviceName`         | `service.name`                                            | `web` / package     |
| `release`             | `service.version`                                         |                     |
| `environment`         | `deployment.environment.name`                             |                     |
| `sampleRate`          | Share of errors to send, 0 to 1                           | `1`                 |
| `tracesSampleRate`    | Share of traces to keep, 0 to 1                           | `1`                 |
| `beforeSend`          | Change an event or return `null` to drop it               |                     |
| `beforeBreadcrumb`    | Change a breadcrumb or return `null` to drop it           |                     |
| `ignoreErrors`        | Strings or patterns matched against the message           |                     |
| `maxBreadcrumbs`      | Breadcrumbs kept per event                                | `30`                |
| `maxEventsPerPage`    | Browser: errors sent per page load                        | `50`                |
| `maxEventsPerMinute`  | Node: errors sent per minute                              | `300`               |
| `integrations`        | Add integrations, or a function that filters the defaults | defaults            |
| `defaultIntegrations` | `false` turns off global handlers and breadcrumbs         |                     |
| `instrumentations`    | OpenTelemetry instrumentations to register                |                     |
| `enabled`             | `false` keeps the SDK quiet, for tests and local dev      | `true`              |

Every event is checked before it is sent: the same error twice in a row is
sent once, values under keys like `password`, `token` or `authorization` are
replaced with `[Filtered]`, card numbers are filtered out of messages, URLs
lose their credentials and secret query parameters, and request breadcrumbs
keep only the path.

These filters run in this package's JavaScript. Native iOS and Android apps
that use Sentry's SDKs directly, and native crashes from React Native, need
their own `beforeSend` to filter anything sensitive.

## Functions

### `init(options)`

Starts the SDK. Call it once, as early as you can.

```ts
init({ dsn, release: 'web@1.4.0' })
```

### `captureException(error, context?)`

Reports an error you caught. Returns the event id.

```ts
try {
  await chargeCard(order)
} catch (error) {
  captureException(error, { tags: { step: 'charge' } })
}
```

### `captureMessage(message, level?)`

Reports a message. `error` and `fatal` messages are issues in Errors; lower
levels are plain logs.

```ts
captureMessage('Stripe webhook signature mismatch', 'error')
```

### `setUser(user)`

Sets who is affected. Pass `null` on sign-out.

```ts
setUser({ id: account.id, email: account.email })
```

### `setTag(key, value)` / `setTags(tags)`

Adds attributes you can filter by.

```ts
setTags({ plan: 'pro', region: 'eu' })
```

### `setContext(name, context)`

Adds a group of details, flattened into `name.key` attributes.

```ts
setContext('cart', { items: 3, currency: 'EUR' })
```

### `setExtra(key, value)` / `setExtras(extras)`

Adds a detail as `extra.key`.

```ts
setExtra('retry', 2)
```

### `addBreadcrumb(breadcrumb)`

Records a step for the trail Errors shows before a browser error. Clicks,
navigation, requests and warnings appear there.

```ts
addBreadcrumb({
  category: 'auth',
  level: 'warning',
  message: 'Token refresh failed'
})
```

### `withScope(callback)`

Runs `callback` with a copy of the scope, so changes stay inside it. On Node
the scope follows the callback across `await`.

```ts
withScope((scope) => {
  scope.setTag('job', job.id)
  captureException(error)
})
```

### `startSpan(options, callback)`

Runs `callback` inside an OpenTelemetry span and ends it when the callback
returns or its promise settles. Errors mark the span as failed.

```ts
const invoice = await startSpan({ name: 'build-invoice', op: 'job' }, () =>
  buildInvoice(order)
)
```

`startInactiveSpan` and `startSpanManual` work as in Sentry; `getActiveSpan`
returns the current OTel span.

### `flush(timeoutMs?)` / `close(timeoutMs?)`

Sends what is queued. `close` also shuts the SDK down. Both resolve to
`false` if the timeout passes first.

```ts
await flush(2000)
```

### `breadcrumbsIntegration(options)` / `globalHandlersIntegration()`

The browser's default integrations. Pass one to change it:

```ts
init({ dsn, integrations: [breadcrumbsIntegration({ console: false })] })
```

On Node the defaults are `onUncaughtExceptionIntegration()` and
`onUnhandledRejectionIntegration()`.

### `ErrorBoundary`

From `@instatus/otel/react`. Reports render errors with the component stack
and shows `fallback` instead.

```tsx
import { ErrorBoundary } from '@instatus/otel/react'
;<ErrorBoundary fallback={<p>Something went wrong.</p>}>
  <Checkout />
</ErrorBoundary>
```

`withErrorBoundary(Component, props)` wraps a component the same way.

## Browser tracing

```ts
import { init } from '@instatus/otel/browser/tracing'

init({
  dsn,
  tracePropagationTargets: [/^https:\/\/api\.example\.com/],
  tracesEndpoint: 'https://collector.example.com/v1/traces'
})
```

`fetch` and XHR get spans and send `traceparent` to the URLs you list, so a
browser request and your API's spans share one trace, and errors carry the
trace id. Browser spans go only to a `tracesEndpoint` you give: the Instatus
collector takes secret API keys, which don't belong in a browser.

## How errors reach Instatus

| From                       | Sent to                                      | Authenticated by                        |
| -------------------------- | -------------------------------------------- | --------------------------------------- |
| Browser, DSN               | `api.instatus.com/v1/browser/<key>/v1/logs`  | Public browser key + allowed origins    |
| Node, DSN                  | the same                                     | Public browser key                      |
| Node, API key              | `otel.instatus.com/v1/{logs,traces,metrics}` | `Authorization: Bearer`, site id header |
| React Native, iOS, Android | `api.instatus.com/sentry/api/1/envelope/`    | Public browser key in the DSN           |

The browser key intake takes OTLP/JSON and keeps exception and real-user
records only.
It groups minified browser stacks by their source-mapped frame, so upload
source maps for each release.

The mobile SDKs send Sentry envelopes. The backend's Sentry intake keeps
their error events and drops sessions, transactions and attachments.

## Contributing

Issues are welcome at [instatushq/otel](https://github.com/instatushq/otel/issues). This repository is published from Instatus's monorepo, so changes are made there and synced here.

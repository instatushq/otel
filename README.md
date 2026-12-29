# Instatus OpenTelemetry SDKs

[Errors](https://instatus.com/error-tracking), [logs](https://instatus.com/log-management) and
[traces](https://instatus.com/apm) for [Instatus](https://instatus.com) from
JavaScript, Swift, Python, Go, Java, .NET, Ruby and PHP, built on
[OpenTelemetry](https://instatus.com/opentelemetry), with the Sentry SDK's API.

| Package                               | Install                                                     | For                                 | Registry                                                                          |
| ------------------------------------- | ----------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------- |
| [`@instatus/otel`](js)                | `npm install @instatus/otel`                                | Browser, Node, React, React Native  | [npm](https://www.npmjs.com/package/@instatus/otel)                               |
| [`Instatus`](swift)                   | Swift Package Manager: `https://github.com/instatushq/otel` | iOS, macOS, tvOS, watchOS, visionOS | [GitHub releases](https://github.com/instatushq/otel/releases)                    |
| [`instatus-otel`](python)             | `pip install instatus-otel`                                 | Python                              | [PyPI](https://pypi.org/project/instatus-otel/)                                   |
| [`github.com/instatushq/otel/go`](go) | `go get github.com/instatushq/otel/go`                      | Go                                  | [pkg.go.dev](https://pkg.go.dev/github.com/instatushq/otel/go)                    |
| [`com.instatus:instatus-otel`](java)  | Maven or Gradle                                             | Java, Kotlin and other JVM apps     | [Maven Central](https://central.sonatype.com/artifact/com.instatus/instatus-otel) |
| [`Instatus.Otel`](dotnet)             | `dotnet add package Instatus.Otel`                          | .NET                                | [NuGet](https://www.nuget.org/packages/Instatus.Otel)                             |
| [`instatus-otel`](ruby)               | `bundle add instatus-otel`                                  | Ruby, Rails                         | [RubyGems](https://rubygems.org/gems/instatus-otel)                               |
| [`instatus/otel`](php)                | `composer require instatus/otel`                            | PHP                                 | [Packagist](https://packagist.org/packages/instatus/otel)                         |

Android apps use [sentry-android](js/README.md#android-sentry-android) with
the Instatus DSN.

Every package shares one version, and each release publishes them together.

Browsers and mobile apps report errors with the page's public DSN:

```ts
import { init } from '@instatus/otel/browser'

init({ dsn: 'https://<key>@api.instatus.com/sentry/1' })
```

Servers send errors, logs, traces and metrics with an API key:

```python
import os
import instatus_otel

instatus_otel.init(api_key=os.environ["INSTATUS_API_KEY"], site_id="<page id>")
```

Each folder's README covers its options and functions.

## Contributing

Issues are welcome. This repository is published from Instatus's monorepo,
so changes are made there and synced here.

## License

MIT

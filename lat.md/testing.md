# Testing

Tests run without provider accounts, Docker or a database server, using in-process provider fakes and local databases; live suites against real accounts are opt-in.

Full report and latest run: [[TESTING.md]].

## Provider Fakes

Each provider has an in-memory HTTP emulator of its REST API, uploads, delivery and webhooks. The real provider code runs against it, so tests exercise production paths.

- Every fake implements [[src/testing/types.ts#FakeProviderServer]]: neutral controls (`addAsset`, `setStatus`, `simulateUpload`, `removeAsset`, `buildWebhook`, `webhookOptions`, `localSigningOptions`, `requests`) so provider-neutral suites can drive any of them.
- Every fake answers `POST /__fake/assets/:id/status`, so E2E tests in another process can drive status over HTTP.
- Fakes are registered in [[src/testing/index.ts#FAKE_PROVIDERS]], which also powers the dev app (`npm run dev`) and the `fake` CLI.
- Fakes are a public export so users can test their own apps ([[examples/testing-with-the-fake/videos.test.ts]], itself run in the integration suite).
- Adding a provider API call requires teaching that provider's fake to handle it.

## Suites

Four layers, each with a clear scope; provider-neutral behaviour is tested once and run against every provider.

- **Unit** ([[test/unit]]): pure modules, REST clients, signing (including vectors from Bunny's reference implementation), webhook verification, option validation, registry validation, frontend source and components.
- **Integration** ([[test/int]]): real Payload through `handleEndpoints`, so routing, auth and access are real. Neutral suites run against the provider selected by `TEST_PROVIDER` and skip unsupported features by capability; provider-specific suites live in `test/int/<provider>`. Runs on SQLite, MongoDB (memory server) and Postgres (embedded).
- **E2E** ([[test/e2e]]): Playwright against the dev app for admin UI and example frontend pages.
- **Live** ([[test/live]]): real accounts, opt-in per provider credentials; each test tags and cleans up what it creates.

CI runs the matrix of provider × database × Payload 3/4 ([[.github/workflows/ci.yml]]); Payload 3 runs in a copied workspace ([[scripts/test-payload3.sh]]).

### Important Test Intent

The tests that protect against data loss, access leaks and rate-limit burn are specified in [[tests]]. Each spec is tied to its test by a `// @lat:` comment, and `lat check` fails when one is missing.

## Adding A Provider

A new provider joins the neutral suites by adding a fake, registering it, and adding it to the CI axes.

Steps: implement `FakeProviderServer` in `src/testing/<id>.ts` and export it; register it in `FAKE_PROVIDERS`; add a credentials check in [[scripts/dev.ts]]; add the id to the `provider` axes in CI; put provider-specific tests in `test/int/<id>/` and `test/unit/<id>/`.

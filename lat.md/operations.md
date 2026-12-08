# Operations

Operational features around the core: viewing stats, the CLI, scheduled jobs, environment configuration and the legacy migration.

## Viewing Stats

Each provider's stats come back in one neutral shape, with per-provider definitions, cached in Payload's KV store to stay under provider rate limits.

- Providers measure different things (Cloudflare reports delivered minutes, not views), so results include `definitions` and omit unreported metrics rather than faking zeros. Shapes are in [[src/core/stats.ts]].
- `cachedStats` in [[src/service/stats.ts]] keys by provider, target, granularity and range; default TTL is 900 s (`stats.cacheSeconds`), `refresh` bypasses it. The cache write is awaited because background writes can be cut off on serverless hosts.
- `stats: false` turns them off (404); `stats.providers` limits which providers expose them.

## CLI

`npx payload-video-streaming` commands in [[src/bin]] for setup and maintenance tasks that shouldn't live in the admin.

- `keys` ([[src/bin/keys.ts]]): create, list, verify and delete Cloudflare/Mux signing keys. Creation prints only the env variables; verify plays a real signed video; it never deletes the key in use.
- `webhooks` ([[src/bin/webhooks.ts]]): prints per-provider setup, registers Cloudflare's webhook by API, and `--check` tests deployed endpoints.
- `orphans` ([[src/bin/orphans.ts]]): dry run by default, `--delete` to act ([[lifecycle#Deletion And Orphans]]).
- `fake` ([[src/bin/runFake.ts]]) and `payload-video-streaming-fake`: a standalone fake provider server.
- `migrate-cf-stream` ([[src/bin/migrate.ts]]): see [[operations#Migration From payload-cf-stream]].

## Jobs

Optional Payload jobs tasks for webhook-free status sync and orphan reporting, with a `cron` shorthand that injects `jobs.autoRun`.

[[src/plugin/tasks.ts#addSyncPendingTask]], [[src/plugin/tasks.ts#addCleanupOrphansTask]] and [[src/plugin/tasks.ts#addAutoRun]] merge with the user's existing `autoRun` (array or function).

## Environment Configuration

[[src/env.ts#videoOptionsFromEnv]] builds plugin options from environment variables, configuring every provider whose credentials are present.

Each provider has its own `*OptionsFromEnv` helper (e.g. [[src/providers/cloudflare/env.ts]]). Variable names are listed in [[docs/configuration.md]] and [[.env.example]].

## Migration From payload-cf-stream

A one-way, idempotent migration from the predecessor package, by copying documents or converting them in place.

[[src/migrate/cfStream.ts#migrateFromCfStream]] with field mapping in [[src/migrate/cfStreamMapping.ts#mapCfStreamDoc]]. The old `cf-stream-videos` slug can be kept so relationships keep working. Guide: [[docs/migrating-from-payload-cf-stream.md]]. Covered by [[test/int/cloudflare/migrate-copy.test.ts]] and [[test/int/cloudflare/migrate-in-place.test.ts]].

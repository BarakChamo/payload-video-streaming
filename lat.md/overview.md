# Overview

payload-video-streaming is a Payload CMS (v3 and v4) plugin that backs one `videos` collection with Cloudflare Stream, Mux or Bunny Stream, from browser upload to playback.

It succeeds the Cloudflare-only `payload-cf-stream` package; [[src/migrate/cfStream.ts#migrateFromCfStream]] moves old documents over. The design history lives in [[docs/plans/multi-provider.md]], whose decisions are implemented.

## Purpose

Editors and frontend code see the same fields, admin, REST API and playback shape whatever provider stores a video, so switching providers for new uploads changes no frontend code.

Verified from [[README.md]] and code:

- The plugin adds a videos collection (and optionally a watermarks collection), a reusable [[src/fields.ts#videoField]], a [[src/blocks.ts#videoBlock]] for layout builders and Lexical, REST endpoints, jobs, and a server API reached with [[src/service.ts#getVideo]].
- Files go from the browser straight to the provider, so the Payload server never streams video bytes and serverless request-size limits don't apply.
- Several providers can be configured at once, including the same provider twice (for example a public and a signed Cloudflare account). Each document records its `provider`; new uploads go to `defaultProvider`. See [[architecture#Provider Registry]].
- Moving a video between providers is out of scope: replacements must stay on the same provider ([[src/service/uploads.ts#createUpload]] rejects a mismatch with 400).

## Package Entry Points

One npm package with subpath exports, so an app loads only the providers it imports; one version, changelog and release flow.

- `payload-video-streaming` ([[src/index.ts]]): plugin, fields, block, access helpers, server API.
- `/cloudflare`, `/mux`, `/bunny`: provider factories [[src/providers/cloudflare/provider.ts#cloudflareStream]], [[src/providers/mux/provider.ts#muxVideo]], [[src/providers/bunny/provider.ts#bunnyStream]], plus standalone REST clients, signing and webhook helpers.
- `/react` ([[src/exports/react.ts]]): `Video`, `VideoBlock`, `videoJSXConverters`, uploader and source hooks. Works in Server and Client Components without importing Payload or Next.js.
- `/client` ([[src/exports/client.ts]]): admin components, referenced by path through Payload's import map.
- `/testing` ([[src/exports/testing.ts]]): in-process provider fakes, see [[testing#Provider Fakes]].
- CLI binaries in [[src/bin]]: `keys`, `webhooks`, `orphans`, `fake`, `migrate-cf-stream`.

## Dependency Policy

Providers are called over REST with `fetch`; no provider SDK is a runtime or peer dependency, keeping installs small.

- `tus-js-client` is the only runtime dependency, and the browser uploader imports it lazily.
- Provider SDKs may be dev dependencies used only via `import type` (see [[src/providers/cloudflare/sdk-compat.ts]]); an oxlint `no-restricted-imports` rule rejects runtime imports.
- [[scripts/check-dist.ts]] fails the build if `dist/` references a dev-only provider package or the packed size exceeds its budget.
- Signing uses `node:crypto` RS256/HMAC directly ([[src/providers/jwt.ts#signRs256Jwt]]), with no JWT library.

## Payload 3 and 4 Compatibility

Both Payload majors are supported from one codebase; differences go through small helpers in [[src/utils]] and are detected at runtime.

[[src/utils/version.ts#payloadMajorVersion]] picks the path. Example: [[src/collection.ts#buildVideosCollection]] sets static `forceSelect` on Payload 3 but a `select` function on Payload 4, so the virtual `playback` field's inputs are always selected. Admin components never import `next/*`; they use `@payloadcms/ui` and the `pvs-` CSS classes in [[src/components/styles.css]].

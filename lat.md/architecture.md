# Architecture

A provider-neutral core (plugin wiring, service, collection, endpoints) talks to providers only through the `VideoProvider` contract and its declared capabilities.

The core (`src/core`, `src/service*`, `src/collection*`, `src/endpoints`) never imports a provider; provider code lives in `src/providers/<id>`. This rule comes from [[CONTRIBUTING.md]] and is enforced by an oxlint `no-restricted-imports` override in [[.oxlintrc.json]], which rejects any import of a provider module from those folders.

## Plugin Wiring

[[src/plugin.ts#videoPlugin]] resolves options, builds one `VideoService`, and adds collections, the video block, jobs and an `onInit` check to the Payload config.

- Options are normalised once by [[src/options.ts#resolveOptions]]; everything downstream reads the resolved shape.
- The service is stored in `config.custom` under [[src/service/shared.ts#SERVICE_KEY]]. [[src/service.ts#getVideo]] finds it by duck typing, not `instanceof`, so it survives bundlers that duplicate module instances.
- `disabled: true` still registers the collections (they are part of the database schema) but with no hooks, endpoints or service.
- Slug clashes for the videos collection, watermarks collection or video block throw at config time.
- `onInit` verifies `audioTracks.sourceCollection` is an upload collection and logs signing problems ([[src/service/signing.ts#logSigningProblems]]), so a bad signing setup surfaces at startup rather than at first play.

## Video Service

`VideoService` is the server API and the single place business logic lives; endpoints, hooks, jobs and the CLI all call into it.

[[src/service.ts#VideoService]] is built as a chain of abstract classes (`ServiceBase` → `ServiceUploads` → `ServiceSync` → `ServicePlayback` → `ServiceMedia` → `ServiceStats`) that delegate to function modules in [[src/service]]. Calls may omit `req`; the service then builds a local request from the Payload instance attached on first `getVideo()`.

Plugin-internal writes go through [[src/service/docs.ts#updateDocSilently]] and [[src/service/docs.ts#createDocSilently]], which set the [[src/service/shared.ts#SKIP_SYNC_CONTEXT_KEY]] context flag so the `beforeChange` hook doesn't push provider-originated data back to the provider. See [[lifecycle#Settings Push]].

## Provider Registry

[[src/core/registry.ts#ProviderRegistry]] holds the configured providers by id, validates each at construction, and resolves a document's provider.

- Ids must match `^[a-z0-9][a-z0-9-_]*$` and be unique; `defaultProvider` must name a configured id (default: the first).
- Looking up an unconfigured id throws an error with HTTP status 501, so documents whose provider was removed from config answer 501 rather than crashing.
- `require()` throws [[src/core/unsupportedFeatureError.ts#UnsupportedFeatureError]] (501) when a feature isn't supported by the document's provider.

Contract and validation details are in [[providers#Provider Contract]].

## Videos Collection

[[src/collection.ts#buildVideosCollection]] defines the `videos` collection: fields from [[src/collection/fields.ts#buildFields]], hooks from [[src/collection/hooks.ts]], and REST endpoints.

- Versions are off; timestamps are on.
- The user's `collection.access` and `collection.override` are applied after the plugin's defaults; embedded-read access wraps the result last ([[playback#Who Can Watch]]).
- Payload's default read access applies when none is set, so by default only logged-in users can read video documents directly.
- A virtual `playback` field carries playback URLs on every REST, GraphQL and Local API read; a forced select keeps the sibling fields it needs even under `select` queries.

## REST Endpoints

Endpoints are mounted on the videos collection by [[src/endpoints/index.ts#buildEndpoints]], static paths before `/:id`, all wrapped by a shared error mapper.

[[src/endpoints/shared.ts#handle]] maps errors consistently: `HttpError` keeps its status; [[src/core/errors.ts#ProviderError]] maps 404→404, 429→429, anything else→502 with provider details; invalid JSON → 400; unknown → 500.

[[src/endpoints/shared.ts#authorize]] checks collection access per document and returns **404, not 403, for documents the caller cannot read**, to avoid leaking existence. Update-only operations then return 403, plus plugin-level `access.upload|playback|manage|stats` checks.

Some endpoints use `disableAuth` and authenticate by signature instead ([[src/endpoints/system.ts#signedEndpoints]]): provider webhooks, generated storyboards and Mux caption sources. Provider-contributed endpoints mount under `/providers/<id>` with `update` access by default ([[src/endpoints/system.ts#providerEndpoints]]).

## Admin UI

Admin React components in [[src/components]] are built from Payload's own components and design tokens and shown only for what the video's provider supports.

They call the plugin's REST API through [[src/components/api.ts]], at a base built by [[src/components/adminUrls.ts#adminUrls]]: the origin of `serverURL`, the Next.js `basePath` (from `NEXT_BASE_PATH`, which Payload's `withPayload` inlines on 3 and 4), then the route, as Payload's own `formatAdminURL` does. Capability info reaches the client via [[src/core/provider.ts#clientProviderInfo]]. UI strings are translatable ([[src/translations/index.ts]]); user translations merge over the plugin's ([[src/plugin.ts#withTranslations]]).

## Frontend Rendering

The `/react` entry turns a populated video (or its `playback` field) into a provider-neutral `VideoSource` and renders it with the provider's iframe or a custom player.

[[src/frontend/source.ts#getVideoSource]] returns null when there are no URLs (relationship not populated, not uploaded, or private with no token). [[src/frontend/useVideoSource.ts#useVideoSource]] fetches playback from the browser when needed and refreshes tokens close to expiry. Custom players receive `{ source, options, title }`; `source.hls` is the portable target.

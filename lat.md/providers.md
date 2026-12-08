# Providers

Each video provider implements one plain-data contract and declares what it supports; the core and admin adapt to those declarations.

## Provider Contract

[[src/core/provider.ts#VideoProvider]] is the interface between core and provider. Methods take and return neutral data, so providers can be written and tested without Payload.

Required: `id`, `label`, `capabilities`, `createDirectUpload`, `getAsset` (resolves `null` when gone), `deleteAsset` (resolves when already gone), `updateAsset`, `playback`. Everything else (captions, audio tracks, downloads, stats, imports, listing, webhooks, watermark profiles, poster choices, frame URLs) is optional and capability-gated.

Assets are addressed by [[src/core/providerAssets.ts#ProviderRef]] (`assetId`, `playbackId`, `uploadId`) and described by the neutral asset shape; [[src/service/shared.ts#assetToDocData]] maps one onto document fields.

## Capabilities

[[src/core/providerCapabilities.ts#ProviderCapabilities]] declares a provider's features. The admin shows only supported panels, and endpoints for anything else answer 501.

Notable values:

- `signedPlayback`: `library` (one setting for every video of that provider), `video` (per-video toggle, for custom providers) or `false`. All three built-in providers use `library`; see [[playback#Signed Playback]].
- `downloads.managed`: `video` (enabled per video) or `library` (provider-wide; admin only shows state).
- `posterFrame`: `time` (any frame) or `choices` (one of the provider's generated thumbnails).
- `storyboard`: `native` (provider publishes seek previews) or `generated` (the plugin serves a WebVTT track, see [[playback#Storyboards]]).
- `uploadProtocols`: which browser upload protocols `createDirectUpload` may return.

[[src/core/provider.ts#posterCapabilities]] applies defaults for the optional poster/storyboard fields.

### Declaration Matches Implementation

At startup [[src/core/registry.ts#validateProvider]] fails if any capability is declared without its method, or a method exists without its capability.

This keeps the admin and endpoints honest: a feature is shown exactly when it can work. Checked pairs include imports, server upload, listing, captions (upload and generate separately), audio tracks (and `update` iff rename or setDefault), per-video downloads, stats (and library stats), watermark profiles, poster choices, generated storyboards and webhooks. Covered by [[test/unit/registry.test.ts]].

## Errors

Provider API failures are [[src/core/errors.ts#ProviderError]] subclasses, branded with `isProviderError` so detection survives duplicated modules.

[[src/core/errors.ts#isProviderError]] is used instead of `instanceof`. HTTP mapping is described in [[architecture#REST Endpoints]].

## Cloudflare Stream

[[src/providers/cloudflare/provider.ts#CloudflareStreamProvider]] uploads by basic POST (≤200 MB) or tus, has per-video allowed origins, generated storyboards and GIF animated posters.

Verified constraints from [[docs/providers/cloudflare.md]] and code:

- An account has **one webhook URL**, so environments sharing an account should use the sync job instead ([[lifecycle#Status Sync]]). It is the only provider whose webhook the CLI can register by API.
- Signing works without a key via Cloudflare's rate-limited `/token` API (signing mode `api`); a local `signingKey` (mode `local`) is recommended for production.
- The poster position is stored by Cloudflare as a fraction of duration, so a requested `thumbnailTime` is applied only once the duration is known ([[lifecycle#Status Sync#Applying Provider State]]).
- tus metadata only carries the name, so custom `meta` is set with an update right after creating the upload.
- Signed-token lifetime is capped just under 24 h ([[src/providers/cloudflare/signing.ts#MAX_TOKEN_TTL_SECONDS]]).

## Mux

[[src/providers/mux/provider.ts#MuxVideoProvider]] creates assets in two steps: a direct upload first, then Mux creates the asset after the file arrives.

Verified from [[docs/providers/mux.md]] and code:

- The document stores `uploadId` first; `assetId`/`playbackId` arrive via webhook or sync, which calls `resolveUpload` ([[src/service/sync.ts#fetchAsset]]). Cancelled or timed-out uploads set the document to `error`.
- Browser uploads use resumable chunked PUT ([[src/components/chunkedUpload.ts]]).
- Webhooks only identify the asset; the plugin re-reads it from the API because Mux can deliver duplicates and out of order.
- Signed vs public is per **playback id**, and a playback id's policy can't change. Changing signing swaps the playback id and deletes the old one, so old URLs stop working immediately; [[src/collection/hooks.ts#beforeChangeHook]] keeps the new `playbackId`.
- Signed playback needs four RS256 tokens (audiences `v`, `t`, `g`, `s`). Mux has no token API, so **without a signing key, signed videos get no URLs**; `muxVideo({ signedPlayback: true })` without a key fails when built.
- Captions are fetched by Mux from a URL, so the plugin publishes the VTT at a short-lived signed URL on its own server ([[src/service/captions.ts#publishCaptionSource]]); the provider must be able to reach the server.

## Bunny Stream

[[src/providers/bunny/provider.ts#BunnyStreamProvider]] uploads by tus signed by the server, signs playback library-wide, and offers one of five generated thumbnails as the poster.

Verified from [[docs/providers/bunny.md]] and code:

- Bunny has no per-video private switch: embed and CDN token authentication are library settings. `signedPlayback` mirrors configuration, on by default when a token key is set; editors can't change it.
- CDN tokens are scoped to the video's directory and signed with `token_ignore_params` by default so players that append query parameters (CMCD, cache busting) keep working.
- Webhooks carry no timestamp header; the plugin checks the HMAC, rejects stale `Timestamp`s, drops repeated `EventId`s, then re-reads state from the API. Webhook and API status numbers differ; both maps are exported.
- Downloads (MP4 fallback) are library-wide; audio tracks are not supported (only from the source file).
- Replace is implemented as a new video plus delete (per [[TESTING.md]]).
- Pending AI-caption state is kept in server process memory and lost on restart (documented behaviour).
- The standard encoding queue can be very slow (15+ minutes at 0% observed); Premium encoding was under a minute.

## Writing A Provider

Custom providers implement `VideoProvider`, pass validation, and are exercised by the provider-neutral suites once a fake is registered.

The steps for a fake and CI axis are in [[testing#Adding A Provider]]. Shared helpers for providers live in [[src/providers/http.ts]], [[src/providers/jwt.ts]] and [[src/providers/envHelpers.ts]].

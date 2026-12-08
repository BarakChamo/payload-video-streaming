# Video Lifecycle

How a video document moves from upload to ready, stays in sync with its provider, and is cleaned up when deleted.

## Status Model

Every provider maps its states onto five neutral statuses in [[src/core/status.ts#VideoStatus]]: `waiting`, `queued`, `processing`, `ready`, `error`.

`ready` and `error` are settled ([[src/core/status.ts#SETTLED_STATUSES]]): the sync job skips them. Playback starts once the provider sets `readyToStream`. Errors carry `error.code` and `error.message`; `notFound` means the asset vanished at the provider.

## Uploads

[[src/service/uploads.ts#createUpload]] asks the provider for a direct upload, then creates (or updates) the document in `waiting` before the browser sends any bytes.

- Upload rules run first ([[src/service/uploads.ts#checkUploadRules]]): `maxFileSize` → 413, `allowedTypes` → 415, custom `validate` → 400. These support member uploads ([[access#Member Uploads]]).
- If the document write fails, the just-created provider upload is deleted so no orphan is left.
- The uploader's identity is recorded as `creator` (custom function or user id, max 64 chars); orphan cleanup uses it to avoid touching other apps' videos in a shared account.
- Server-side alternatives: `importFromUrl`, `uploadFile`, and `adoptExisting` (creates documents for untracked provider assets; idempotent; never deletes assets). See [[src/service/imports.ts]] and [[src/service/sync.ts#adoptExisting]].
- Browser upload code for all protocols is shared by the admin and the public `useVideoUpload`/`useUploadQueue` hooks ([[src/components/uploadFile.ts]]); the list uploader runs 3 uploads at a time.

### Replacing A Video

A replacement upload keeps the original playing until the replacement is ready, so a cancelled or failed replacement never loses the original.

In [[src/service/uploads.ts#createUpload]], a ready original becomes `replacedAssetId`; it is deleted only when the new asset reaches `readyToStream` ([[src/service/sync.ts#applyAsset]]). A previous asset that never became ready is deleted immediately. Replacement clears captions, audio tracks and downloads, and must use the same provider.

## Status Sync

Encoding happens in the background; the plugin learns about state changes through four interchangeable paths that all converge on `applyAsset`.

1. Admin polling while an editor has the video open (`POST /:id/sync`).
2. Provider webhooks ([[src/service/webhooks.ts#handleWebhook]]).
3. The `syncPending` jobs task on a cron ([[src/plugin/tasks.ts#addSyncPendingTask]]).
4. `POST /sync-pending` from any external cron; it only touches documents the caller may update.

[[src/service/sync.ts#syncPending]] checks unsettled documents with an asset or upload id, oldest `updatedAt` first, up to `limit`. A missing asset is marked `error`/`notFound` ([[src/service/sync.ts#markMissing]]); per-document failures are counted and logged, never fatal.

### Webhooks

Webhooks are verified by the provider, deduplicated by delivery id, then applied; the latest delivery and rejection per provider are stored for health display.

- The route is `POST /api/<videos>/webhook/<provider id>`, authenticated by signature, not session.
- A provider that supports webhooks but has no secret configured answers 404 with setup hints.
- Delivery ids are remembered per provider, the last 1000, **in process memory** ([[src/service/serviceBase.ts#ServiceBase]]). An id is remembered only after its event applied, so a provider retry after a failure isn't skipped. Dedupe is per server instance and resets on restart by design: a repeat that gets past it re-reads the same provider state, so applying it changes nothing ([[docs/webhooks.md]]).
- Health (last delivery, last rejection) lives in Payload's KV store and feeds `GET /webhooks/status` and the admin panel ([[src/service/webhooks.ts#webhookStatus]]).
- If an event lacks asset state, the core re-reads the asset; a webhook for an asset that no longer exists marks a non-error document `notFound`.

### Applying Provider State

[[src/service/sync.ts#applyAsset]] is the single convergence point that writes provider state onto the document, silently.

In order: apply a pending poster time once the video is ready (Cloudflare needs the duration), reconcile signing with the provider's current setting ([[src/service/signing.ts#reconcileSigning]]), map the asset to fields, keep a requested `thumbnailTime` until it can be applied, delete a superseded `replacedAssetId` once ready.

## Settings Push

Editor changes (title, `meta`, allowed origins, poster time, poster choice/image) are pushed to the provider in `beforeChange`, **before** the database write.

[[src/collection/hooks.ts#beforeChangeHook]] calls [[src/service/settings.ts#pushSettings]]. Pushing first means a provider rejection aborts the update on every database adapter, with or without transactions. Writes flagged with [[src/service/shared.ts#SKIP_SYNC_CONTEXT_KEY]] (plugin-internal, provider-originated) are not pushed back. A poster image the provider can't fetch (private or local URL) is logged and does not block the save.

`signedPlayback` is forced from the provider configuration on create and preserved on update for `library` providers, so editors and API clients can't change it per video.

## Lifecycle Hooks

`hooks.afterStatusChange`, `onReady` and `onError` run in `afterChange` whenever `status` changes, however the change arrived (upload, webhook, sync).

[[src/collection/hooks.ts#afterChangeHook]] logs hook errors and never throws them. It temporarily clears the skip-sync flag while hooks run, so writes made by hooks (for example a title change) still reach the provider.

## Deletion And Orphans

Deleting a document deletes its provider asset (`deleteFromProvider`, default on); failures are recorded so orphan cleanup can retry them later.

[[src/collection/hooks.ts#afterDeleteHook]]:

- Also deletes a pending `replacedAssetId`, and cancels an upload that never became an asset (Mux).
- Skips the delete if another document still references the same asset.
- On provider failure the document is still deleted; the asset is logged and recorded in KV ([[src/service/failedDeletes.ts#recordFailedDelete]]).

[[src/service/orphans.ts#cleanupOrphans]] finds provider assets no document references. Safety rules (verified):

- Dry run by default.
- References are checked across `assetId`, `replacedAssetId` and `uploadId`, for **any** provider.
- Assets newer than the grace period (default 7 days) are skipped; `orphans.creator` limits scope in shared accounts.
- Everything is listed before anything is deleted, because deleting while paging shifts page-numbered lists (Bunny).
- Each orphan is re-checked just before deletion in case a document was created meanwhile.
- Recorded failed deletes are retried regardless of age or creator, and forgotten once gone or referenced again.

The jobs task variant is report-only ([[src/plugin/tasks.ts#addCleanupOrphansTask]]).

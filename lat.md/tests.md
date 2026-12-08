---
lat:
  require-code-mention: true
---
# Tests

Specs for the tests that protect against data loss, access leaks and rate-limit burn. Each leaf is referenced by exactly one `// @lat:` comment at its test.

Suite layout and fakes are described in [[testing]]. `lat check` fails when a spec here has no test comment, or a comment points at a missing spec.

## Settings Push

Edits reach the provider before the database write, and only edits that came from users ([[lifecycle#Settings Push]]).

### Provider rejection aborts the update

When the provider refuses a pushed change, the Payload update fails and the document keeps its old values, on every database adapter.

### Provider-originated writes are not pushed back

Writes the plugin makes from provider state (sync, webhooks) carry the skip-sync flag and never call the provider's update API.

### Cleared poster time is cleared at the provider

Emptying `thumbnailTime` sends `null` to the provider, so the next sync can't bring the old poster time back.

## Uploads And Replacement

Uploads never leave orphans behind, and a replacement never loses the playing original ([[lifecycle#Uploads]]).

### Replacement keeps the original until ready

The original asset stays as `replacedAssetId` and keeps playing until the replacement is ready, then it is deleted.

### Unfinished replacement is discarded when replaced again

A replacement that never became ready is deleted immediately when another replacement starts; only a ready original is worth keeping.

### Failed document write deletes the new asset

If the document can't be written after the provider created an upload, the provider upload is deleted so nothing is orphaned.

### Replacement stays on the same provider

A replacement naming a different provider than the stored video is rejected; moving videos between providers is unsupported.

## Status Sync

Status reaches the document without webhooks, and failures are contained ([[lifecycle#Status Sync]]).

### Sync settles pending videos and marks vanished ones

`syncPending()` moves processing documents to ready and marks documents whose asset is gone as `error` with code `notFound`.

### Sync respects its limit and survives API failures

Provider API failures are counted per document without aborting the run, and no more than `limit` documents are checked.

### Two-step uploads resolve to their asset

For providers that create assets after the upload (Mux), sync resolves the pending `uploadId` to its `assetId` and playback id.

## Webhooks

Only authentic deliveries are applied, retries after failures are not lost, and duplicates can't move a document backwards ([[lifecycle#Status Sync#Webhooks]]).

### Unsigned and invalid webhooks are rejected

Notifications without a signature, or with a wrong one, answer 401 and change nothing.

### Retried delivery is applied after a failed attempt

A delivery id is remembered only after its event applied, so the provider's retry of a failed delivery is not dropped as a duplicate.

### Mux duplicates and out-of-order deliveries are harmless

Mux events only identify the asset; the plugin re-reads current state, so repeated or late events can't regress the document.

### Bunny duplicate deliveries are dropped

Repeated Bunny notifications with the same `EventId` are applied once.

## Deletion And Orphans

Deletes never lose track of provider assets, and cleanup never deletes what a document still uses ([[lifecycle#Deletion And Orphans]]).

### Document is deleted even when the provider fails

A provider error during `afterDelete` is logged and recorded for orphan cleanup; the document delete still succeeds.

### Orphan cleanup dry-runs then deletes only unreferenced videos

`cleanupOrphans()` reports without deleting by default, and with `dryRun: false` deletes only assets no document references.

### Failed deletes are retried whatever their age or creator

A recorded failed delete is retried on the next cleanup run even if the asset is recent or has another creator.

## Playback And Access

URLs and documents reach only the readers allowed to have them, without unexpected provider API calls ([[playback]], [[access]]).

### Plain reads never call the token API

Reading a document signs only locally; the rate-limited Cloudflare `/token` API is used only by the playback endpoint.

### Embedded public videos play for page readers

Logged-out visitors who can read a page get playback URLs for the public videos it embeds, through the Local API and REST.

### Embedded-only readers get a trimmed document

Readers who see a video only through embedding get the player fields; readers with direct access get the full document.

### Signed videos are not exposed through embedding

Embedding never grants a logged-out visitor access to a signed video.

### Other users' videos answer 404

With owner-scoped access, every endpoint answers 404 for others' videos, so existence isn't leaked.

### Sync-pending only touches updatable documents

`POST /sync-pending` applies the caller's update constraint instead of refreshing every pending document.

## Providers

Provider declarations and configuration fail fast and safely ([[providers]]).

### Undeclared or mismatched capabilities are rejected

`validateProvider` fails when a feature is implemented but not declared, or caption actions don't match the declaration.

### Documents of an unconfigured provider answer 501

A document whose provider was removed from the config answers 501 instead of crashing.

### Bad signing keys fail at build without leaking the key

Truncated or garbled keys fail when the provider is built; the error names the variable and never includes the key.

## Admin

The admin components reach the plugin's REST API wherever the app is mounted ([[architecture#Admin UI]]).

### Admin URLs include the Next.js basePath

API and admin bases put the Next.js `basePath` between the `serverURL` origin and the route, and a root admin route never yields a `//` link (issue #14).

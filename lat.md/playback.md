# Playback

How playback URLs are built, signed and exposed, and who is allowed to receive them.

## Playback URLs

[[src/service/playback.ts#getPlayback]] asks the document's provider for URLs (HLS, optional DASH, iframe, thumbnail, poster, storyboard) and returns a neutral playback object.

The virtual `playback` field fills this on every read ([[src/collection/fields.ts]]). Two rules there are deliberate:

- Reads use `localSigningOnly`, so a plain document read never calls a provider's rate-limited token API (Cloudflare `/token`). Browser clients needing an API-minted token call `GET /:id/playback` instead.
- Readers who fail `access.playback` get `urls: null`, signed or not.

A document without `assetId` has no playback (409 from the endpoint).

## Signed Playback

Signing is one setting per provider, not per video: every video a provider stores is signed or none is. Public and private videos need two provider entries with different ids.

- Turned on with the provider's `signedPlayback` option, or for all providers with `upload.signedPlayback`. [[src/service/signing.ts#signedFor]] decides the value for a provider.
- The document's `signedPlayback` mirrors configuration; it is forced in `beforeChange` ([[lifecycle#Settings Push]]).
- When the setting changes, existing videos are brought in line on their next sync ([[src/service/signing.ts#reconcileSigning]]) or all at once with [[src/service/signing.ts#applySigning]].
- Tokens are signed locally with the provider's key wherever possible (no API call per view). Each provider reports its mode (`local`, `api`, `none`) via `playbackSigning`; [[src/service/signing.ts#signingStatus]] backs `GET /signing/status`, the admin panel and startup warnings. Mode `none` with signing on logs an error at startup because those videos won't play.
- Signing keys are validated when the provider is built (truncated, garbled, non-RSA keys fail), and errors name the variable, never the key.

### Token Lifetime

Token lifetime is `playback.expiresIn`, extended to outlast the video by `coverDuration`, and capped by the provider's maximum.

[[src/service/playback.ts#tokenLifetime]] computes `min(max(expiresIn, duration × factor + margin), maxTokenTtlSeconds)`. The global cap is 24 h ([[src/options/shared.ts#MAX_TOKEN_TTL_SECONDS]]); providers may set lower ones.

## Plugin-Signed URLs

Some resources are served by the plugin itself at HMAC-signed, expiring URLs keyed with the Payload secret, so they work without a Payload session.

[[src/service/shared.ts#signature]] signs `(scope, id, expires)`; [[src/service/playback.ts#validSignature]] checks it with a timing-safe compare and rejects expired times. Scopes in use: `storyboard` and `caption-source` (Mux caption fetching).

## Storyboards

Seek previews are published for every provider as a standard WebVTT thumbnails track at `source.storyboard`.

For `storyboard: 'generated'` providers (Cloudflare, Bunny), the plugin serves the track at a signed URL valid at least one hour ([[src/service/playback.ts#readStoryboard]]), built from `frameUrl()` frames ([[src/core/storyboard.ts#buildStoryboardVtt]]) or the provider's own `storyboardVtt()` (Bunny's sprite sheets). It is only offered once the video is ready and has a duration. Mux publishes its own (`native`).

## Who Can Watch

Video documents follow collection access (logged-in users by default), but videos embedded in a page are readable by anyone who can read that page, unless restricted.

[[src/plugin/embeddedReads.ts#withEmbeddedReads]] wraps the collection's read access:

- [[src/fields.ts#videoField]] records, in `req.context`, the ids of videos a document embeds before Payload populates the relationship ([[src/fields.ts#embeddedVideoIds]]).
- Read access then also allows those ids, except signed videos and (with `moderation`) unapproved ones.
- Visitors who can read a video only through embedding get a trimmed document ([[src/plugin/embeddedReads.ts#EMBEDDED_VIDEO_FIELDS]] plus `playback.embeddedFields`); owner, `meta`, `creator` and raw provider data are dropped.
- Base-access answers are memoised per request to avoid repeated counts.

The scope is one request: embedding only grants access to reads that happen in the same request as the embedding document. Covered by [[test/int/public-playback.test.ts]] and [[test/int/field-access.test.ts]].

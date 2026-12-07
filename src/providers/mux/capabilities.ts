import type { ProviderCapabilities, WebhookSetup } from '../../core/provider.js'
import { MUX_STATS_CAPABILITY } from './stats.js'

export const MUX_CAPABILITIES: ProviderCapabilities = {
	adoptExisting: true,
	allowedOrigins: false,
	// Mux names tracks and needs a language; the primary (uploaded) audio always stays the default.
	audioTracks: { language: true, rename: true, setDefault: false },
	captions: { generate: true, upload: true },
	dash: false,
	downloads: { managed: 'video', types: ['default', 'audio'] },
	importFromUrl: true,
	progress: true,
	serverUpload: true,
	// One setting for every video (`signedPlayback` option).
	signedPlayback: 'library',
	thumbnailTime: true,
	posterFrame: 'time',
	animatedPoster: 'clip',
	storyboard: 'native',
	// Mux Data: needs a token with Mux Data read access, and a Mux Data SDK in the player.
	stats: MUX_STATS_CAPABILITY,
	uploadProtocols: ['put-chunked'],
	// An overlay image input (`overlay_settings`) on every new asset; Mux has no reusable profiles.
	watermarks: 'overlay',
	webhooks: true,
}

/** @description How to point a Mux webhook at the plugin. */
export const MUX_WEBHOOK_SETUP: WebhookSetup = {
	secret: 'MUX_WEBHOOK_SECRET (`webhook.secret`)',
	secretLocation: "the webhook's signing secret in the Mux dashboard (Settings → Webhooks)",
	steps: [
		'In the Mux dashboard, open Settings → Webhooks and select the environment your access token belongs to.',
		'Create a webhook with the URL {url}.',
		"Copy the webhook's signing secret into MUX_WEBHOOK_SECRET (or `webhook.secret`).",
	],
}

/**
 * @description What to do about signing, shown by the admin's signing status and the startup check:
 * check the key in use (`local`), or set one up.
 */
export const muxSigningHelp = (local: boolean): string =>
	local
		? 'Check that Mux accepts the key: `npx payload-video-streaming keys verify --provider mux`. To rotate it, see "Rotating the signing key" in the Mux docs.'
		: 'Create a key with `npx payload-video-streaming keys create --provider mux` and set MUX_SIGNING_KEY_ID and MUX_SIGNING_KEY_PRIVATE (`signingKey`).'

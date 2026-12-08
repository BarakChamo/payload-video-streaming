import { describe, expect, it, vi } from 'vitest'

import { resolveOptions } from '../../src/options.js'
import { bunnyStream } from '../../src/providers/bunny/provider.js'
import { resolveCloudflareOptions } from '../../src/providers/cloudflare/options.js'
import { cloudflareStream } from '../../src/providers/cloudflare/provider.js'
import { resolveMuxOptions } from '../../src/providers/mux/options.js'
import { muxVideo } from '../../src/providers/mux/provider.js'
import { VideoService } from '../../src/service.js'
import { signingProblem } from '../../src/service/signing.js'
import type { VideoPluginOptions } from '../../src/types.js'
import { defined } from '../helpers/defined.js'
import { base64Pem, ecPem, thrownMessage } from '../helpers/keys.js'
import { typed } from '../helpers/typed.js'
import { pluginConfig } from './options-support.js'

const cf = { accountId: 'a', apiToken: 't' }
const mux = { tokenId: 'i', tokenSecret: 's' }
const bunny = { apiKey: 'k', cdnHostname: 'vz-1.b-cdn.net', libraryId: '1' }

/** @description A real key's base64 PEM, cut short as a truncated secret would be. */
const truncated = (): string => base64Pem().slice(0, 400)

/** @description Runs the plugin's `onInit` with a logger that records what it logs. */
const startPayload = async (options: VideoPluginOptions) => {
	const logger = {
		error: vi.fn<(message: string) => void>(),
		warn: vi.fn<(message: string) => void>(),
	}
	const onInit = defined(pluginConfig(options).onInit)
	await onInit(typed({ collections: {}, logger }))
	return logger
}

describe('signing keys are checked when the provider is built', () => {
	// @lat: [[tests#Providers#Bad signing keys fail at build without leaking the key]]
	it('rejects a truncated or garbled Cloudflare key, naming the variable but not the secret', () => {
		const secret = truncated()
		const message = thrownMessage(() =>
			resolveCloudflareOptions({ ...cf, signingKey: { keyId: 'k', pem: secret } }),
		)
		expect(message).toMatch(/CLOUDFLARE_STREAM_SIGNING_KEY_PEM.*not a valid private key/u)
		expect(message).not.toContain(secret)
		expect(() =>
			resolveCloudflareOptions({ ...cf, signingKey: { jwk: '{"kty":', keyId: 'k' } }),
		).toThrow(/CLOUDFLARE_STREAM_SIGNING_KEY_JWK.*must be JSON/u)
		expect(() =>
			resolveCloudflareOptions({ ...cf, signingKey: { jwk: { kty: 'RSA', n: 'x' }, keyId: 'k' } }),
		).toThrow(/not a valid RSA private key/u)
	})

	it('rejects keys that are not RSA', async () => {
		const ec = await ecPem()
		expect(() => resolveCloudflareOptions({ ...cf, signingKey: { keyId: 'k', pem: ec } })).toThrow(
			/must be RSA keys \(got ec\)/u,
		)
		expect(() => resolveMuxOptions({ ...mux, signingKey: { keyId: 'k', privateKey: ec } })).toThrow(
			/MUX_SIGNING_KEY_PRIVATE.*must be RSA keys/u,
		)
	})

	it('rejects a truncated Mux key, and accepts keys as the providers return them', () => {
		const secret = truncated()
		const message = thrownMessage(() =>
			resolveMuxOptions({ ...mux, signingKey: { keyId: 'k', privateKey: secret } }),
		)
		expect(message).toMatch(/MUX_SIGNING_KEY_PRIVATE.*not a valid PEM private key/u)
		expect(message).not.toContain(secret)
		expect(() =>
			resolveMuxOptions({ ...mux, signingKey: { keyId: 'k', privateKey: base64Pem() } }),
		).not.toThrow()
		expect(() =>
			resolveCloudflareOptions({ ...cf, signingKey: { keyId: 'k', pem: base64Pem() } }),
		).not.toThrow()
	})
})

describe('playback signing status', () => {
	it('is local with a key, else the rate-limited API (Cloudflare) or nothing (Mux)', () => {
		const local = cloudflareStream({ ...cf, signingKey: { keyId: 'kid', pem: base64Pem() } })
		expect(local.playbackSigning).toMatchObject({ keyId: 'kid', mode: 'local' })
		expect(local.playbackSigning.help).toContain('keys verify --provider cloudflare')
		expect(cloudflareStream(cf).playbackSigning).toMatchObject({ mode: 'api' })
		expect(cloudflareStream(cf).playbackSigning.help).toContain('keys create --provider cloudflare')
		const muxLocal = muxVideo({ ...mux, signingKey: { keyId: 'm', privateKey: base64Pem() } })
		expect(muxLocal.playbackSigning).toMatchObject({ keyId: 'm', mode: 'local' })
		expect(muxVideo(mux).playbackSigning).toMatchObject({ mode: 'none' })
		expect(muxVideo(mux).playbackSigning.help).toContain('keys create --provider mux')
	})

	it("is local with Bunny's token keys, which have no id", () => {
		const signing = bunnyStream({ ...bunny, cdnTokenKey: 'x' }).playbackSigning
		expect(signing.mode).toBe('local')
		expect(signing.keyId).toBeUndefined()
		expect(signing.help).toContain('bunny.net dashboard')
		expect(bunnyStream(bunny).playbackSigning.mode).toBe('none')
	})

	it("reports, per provider, whether new videos are signed (the provider's option, else the plugin's)", () => {
		const service = new VideoService(
			resolveOptions({
				providers: [
					cloudflareStream(cf),
					muxVideo({ ...mux, signedPlayback: false }),
					bunnyStream({ ...bunny, cdnTokenKey: 'x' }),
				],
				upload: { signedPlayback: true },
			}),
		)
		expect(
			service.signingStatus().map((s) => [s.provider, s.signsByDefault, s.mode]),
		).toStrictEqual([
			['cloudflare', true, 'api'],
			['mux', false, 'none'],
			['bunny', true, 'local'],
		])
	})

	it('names a problem only when signed videos are signed through an API or not at all', () => {
		const status = { help: 'Do this.', label: 'Cloudflare Stream', provider: 'cloudflare' }
		expect(signingProblem({ ...status, mode: 'api', signsByDefault: false })).toBeNull()
		expect(
			signingProblem({ ...status, keyId: 'k', mode: 'local', signsByDefault: true }),
		).toBeNull()
		expect(signingProblem({ ...status, mode: 'api', signsByDefault: true })).toBe(
			'Cloudflare Stream videos are signed through its rate-limited token API: every signed URL is one API call, and the admin shows no thumbnails for signed videos. Do this.',
		)
		expect(signingProblem({ ...status, mode: 'none', signsByDefault: true })).toMatch(
			/no signing key, so they won't play\. Do this\.$/u,
		)
	})
})

describe('signing problems are logged when Payload starts', () => {
	it('warns about API signing and errors when signed videos have no key', async () => {
		const logger = await startPayload({
			providers: [cloudflareStream({ ...cf, signedPlayback: true }), muxVideo(mux)],
			upload: { signedPlayback: true },
		})
		expect(logger.warn).toHaveBeenCalledWith(
			expect.stringMatching(/^\[payload-video-streaming\] Cloudflare Stream videos .*token API/u),
		)
		expect(logger.error).toHaveBeenCalledWith(
			expect.stringMatching(
				/^\[payload-video-streaming\] Mux videos are signed, but there's no signing key/u,
			),
		)
	})

	it('stays quiet when signed videos are signed locally, or nothing is signed', async () => {
		const key = { keyId: 'kid', pem: base64Pem() }
		const logger = await startPayload({
			providers: [
				cloudflareStream({ ...cf, signedPlayback: true, signingKey: key }),
				muxVideo(mux),
			],
		})
		expect(logger.warn).not.toHaveBeenCalled()
		expect(logger.error).not.toHaveBeenCalled()
	})
})

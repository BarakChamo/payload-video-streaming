/**
 * @description Live tests of the `keys` command against real Cloudflare Stream and Mux accounts:
 * creates a signing key, finds it in the list, verifies it by playing a signed video, catches a
 * mismatched key, and deletes it. Each suite imports one short signed video, and everything it
 * creates is deleted in teardown. The key in the environment, if any, is never deleted.
 */
import { setTimeout as sleep } from 'node:timers/promises'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { StreamClient } from '../../src/providers/cloudflare/client.js'
import { cloudflareStream } from '../../src/providers/cloudflare/provider.js'
import { defined } from '../helpers/defined.js'
import { envLines, runKeysCommand as run } from '../helpers/keysCli.js'
import type { Env } from '../helpers/keysCli.js'
import {
	credentials,
	enabled as cloudflareEnabled,
	realProviderOptions,
	waitReady,
} from './cloudflare.shared.js'
import { CREATOR, PUBLIC_SAMPLE } from './live.shared.js'
import { enabled as muxEnabled, useLiveMux } from './mux.shared.js'

const cloudflareClient = (): StreamClient => new StreamClient(credentials())

/**
 * @description Runs `keys verify` until it passes or 90 s go by: a new key, or a newly signed
 * video, can take a moment to reach the provider's edge.
 */
const verifyEventually = async (argv: string[], env: Env) => {
	let result = await run(argv, env)
	for (let i = 0; i < 15 && result.code !== 0; i += 1) {
		await sleep(6000)
		result = await run(argv, env)
	}
	return result
}

/** @description The process environment without the given provider's signing key. */
const withoutKey = (prefix: 'CLOUDFLARE_STREAM_SIGNING_KEY' | 'MUX_SIGNING_KEY'): Env =>
	Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(prefix)))

describe.skipIf(!cloudflareEnabled)('live keys: Cloudflare Stream', () => {
	const base = withoutKey('CLOUDFLARE_STREAM_SIGNING_KEY')
	let videoId: string | undefined
	let keyId: string | undefined

	beforeAll(async () => {
		const provider = cloudflareStream(realProviderOptions())
		const asset = await provider.importFromUrl({
			creator: CREATOR,
			signedPlayback: true,
			title: 'live keys',
			url: PUBLIC_SAMPLE,
		})
		videoId = asset.assetId
		await waitReady(cloudflareClient(), asset.assetId)
	})

	afterAll(async () => {
		if (keyId !== undefined) {
			await cloudflareClient()
				.deleteSigningKey(keyId)
				.catch(() => {})
		}
		if (videoId !== undefined) {
			await cloudflareClient()
				.deleteVideo(videoId)
				.catch(() => {})
		}
	})

	it('creates a key that lists as in use and plays a signed video, then deletes it', async () => {
		const video = defined(videoId, 'the signed video')
		const created = await run(['create', '--provider', 'cloudflare'], base)
		expect(created.code).toBe(0)
		const vars = envLines(created.out)
		keyId = defined(vars.CLOUDFLARE_STREAM_SIGNING_KEY_ID)
		const env = { ...base, ...vars }

		const listed = await run(['list', '--provider', 'cloudflare'], env)
		expect(listed.out).toContain(`${keyId}  created `)
		expect(listed.out).toContain('<- in use')

		const verified = await verifyEventually(
			['verify', '--provider', 'cloudflare', '--video', video],
			env,
		)
		expect(verified.out).toBe(
			`OK: Cloudflare Stream accepts key ${keyId}. A token signed with it plays video ${video}.`,
		)

		const mismatched = await run(['verify', '--provider', 'cloudflare', '--video', video], {
			...env,
			CLOUDFLARE_STREAM_SIGNING_KEY_ID: '0123456789abcdef0123456789abcdef',
		})
		expect(mismatched.code).toBe(1)
		expect(mismatched.err).toMatch(/^REJECTED: .*HTTP 401/u)

		const deleted = await run(['delete', keyId, '--provider', 'cloudflare', '--force'], env)
		expect(deleted.out).toBe(`Deleted Cloudflare Stream signing key ${keyId}.`)
		const after = await run(['list', '--provider', 'cloudflare'], base)
		expect(after.out).not.toContain(keyId)
		keyId = undefined
	})
})

describe.skipIf(!muxEnabled)('live keys: Mux', () => {
	const live = useLiveMux()
	const base = withoutKey('MUX_SIGNING_KEY')
	let assetId: string
	let keyId: string | undefined

	beforeAll(async () => {
		const asset = await live.mux.importFromUrl({
			creator: CREATOR,
			signedPlayback: true,
			title: 'live keys',
			url: PUBLIC_SAMPLE,
		})
		assetId = asset.assetId
		live.assets.add(assetId)
		await live.waitReady(assetId)
	})

	afterAll(async () => {
		if (keyId !== undefined) {
			await live.client.deleteSigningKey(keyId).catch(() => {})
		}
	})

	it('creates a key that plays a signed video, catches a deleted one, then deletes it', async () => {
		const created = await run(['create', '--provider', 'mux'], base)
		expect(created.code).toBe(0)
		const vars = envLines(created.out)
		keyId = defined(vars.MUX_SIGNING_KEY_ID)
		const env = { ...base, ...vars }

		const verified = await verifyEventually(
			['verify', '--provider', 'mux', '--video', assetId],
			env,
		)
		expect(verified.out).toBe(
			`OK: Mux accepts key ${keyId}. A token signed with it plays video ${assetId}.`,
		)

		const deleted = await run(['delete', keyId, '--provider', 'mux', '--force'], env)
		expect(deleted.out).toBe(`Deleted Mux signing key ${keyId}.`)
		keyId = undefined
		const listed = await run(['list', '--provider', 'mux'], env)
		expect(listed.code).toBe(1)
		expect(listed.err).toMatch(/account has no such key/u)
	})

	it('finds a signed video on its own to verify the configured key', async () => {
		const result = await verifyEventually(['verify', '--provider', 'mux'], {
			...base,
			MUX_SIGNING_KEY_ID: live.options.signingKey?.keyId,
			MUX_SIGNING_KEY_PRIVATE: live.options.signingKey?.privateKey,
		})
		expect(result.out).toMatch(/^OK: Mux accepts key /u)
	})
})

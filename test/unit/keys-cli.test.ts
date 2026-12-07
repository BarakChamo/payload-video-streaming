import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { parseKeysArgs } from '../../src/bin/args.js'
import { FakeCloudflareStream } from '../../src/testing/cloudflare.js'
import { FakeMux } from '../../src/testing/mux.js'
import { defined } from '../helpers/defined.js'
import { envLines, runKeysCommand as run } from '../helpers/keysCli.js'
import type { Env } from '../helpers/keysCli.js'
import { requestUrl } from './_fetch.js'

/** @description What a run printed on stderr. */
const errorOf = async (argv: string[], env: Env): Promise<string> => {
	const { err } = await run(argv, env)
	return err
}

/** @description What a run printed on stdout. */
const outputOf = async (argv: string[], env: Env): Promise<string> => {
	const { out } = await run(argv, env)
	return out
}

/** @description A run's exit code. */
const codeOf = async (argv: string[], env: Env): Promise<number> => {
	const { code } = await run(argv, env)
	return code
}

/** @description Creates a key with `keys create` and returns its variables. */
const createKey = async (env: Env): Promise<Env> => envLines(await outputOf(['create'], env))

describe('keys CLI arguments', () => {
	it('defaults to list and reads the provider, video and force flags', () => {
		expect(parseKeysArgs([])).toStrictEqual({
			action: 'list',
			force: false,
			keyId: undefined,
			provider: undefined,
			video: undefined,
		})
		expect(parseKeysArgs(['delete', 'k1', '--force', '--provider', 'mux'])).toMatchObject({
			action: 'delete',
			force: true,
			keyId: 'k1',
			provider: 'mux',
		})
		expect(parseKeysArgs(['verify', '--video', 'v1']).video).toBe('v1')
	})

	it('rejects unknown commands, missing ids, stray arguments and misplaced flags', () => {
		expect(() => parseKeysArgs(['rotate'])).toThrow(/Unknown keys command "rotate"/u)
		expect(() => parseKeysArgs(['delete'])).toThrow(/needs the id/u)
		expect(() => parseKeysArgs(['create', 'extra'])).toThrow(/Unexpected argument "extra"/u)
		expect(() => parseKeysArgs(['delete', 'a', 'b'])).toThrow(/Unexpected argument "b"/u)
		expect(() => parseKeysArgs(['list', '--video', 'v'])).toThrow(/--video only/u)
		expect(() => parseKeysArgs(['create', '--force'])).toThrow(/--force only/u)
		expect(() => parseKeysArgs(['--nope'])).toThrow(/--nope/u)
	})
})

describe('keys command: choosing the provider', () => {
	it('needs credentials, and --provider when several providers are configured', async () => {
		await expect(errorOf([], {})).resolves.toMatch(/No Cloudflare Stream or Mux credentials/u)
		const both = await run([], {
			CLOUDFLARE_ACCOUNT_ID: 'a',
			CLOUDFLARE_STREAM_API_TOKEN: 't',
			MUX_TOKEN_ID: 'i',
			MUX_TOKEN_SECRET: 's',
		})
		expect(both.code).toBe(1)
		expect(both.err).toMatch(/pass --provider cloudflare or mux/u)
		await expect(errorOf(['--provider', 'mux'], {})).resolves.toMatch(/No Mux credentials/u)
		await expect(errorOf(['--provider', 'bunny'], {})).resolves.toMatch(/bunny.net dashboard/u)
		await expect(errorOf(['--provider', 'vimeo'], {})).resolves.toMatch(/Unknown provider "vimeo"/u)
	})
})

describe('keys command: Cloudflare Stream', () => {
	let fake: FakeCloudflareStream
	let base: Env

	beforeAll(async () => {
		fake = await new FakeCloudflareStream().start()
	})

	beforeEach(() => {
		fake.reset()
		const o = fake.providerOptions
		base = {
			CLOUDFLARE_ACCOUNT_ID: o.accountId,
			CLOUDFLARE_STREAM_API_BASE_URL: defined(o.apiBaseUrl, 'apiBaseUrl'),
			CLOUDFLARE_STREAM_API_TOKEN: o.apiToken,
			CLOUDFLARE_STREAM_DELIVERY_BASE_URL: defined(o.deliveryBaseUrl, 'deliveryBaseUrl'),
		}
	})

	afterAll(async () => {
		await fake.stop()
	})

	it('creates a key, prints only its variables on stdout, and lists it as in use', async () => {
		const empty = await run(['list'], base)
		expect(empty.code).toBe(0)
		expect(empty.out).toContain('Cloudflare Stream signing keys: 0')
		expect(empty.out).toContain('keys create --provider cloudflare')

		const created = await run(['create'], base)
		expect(created.code).toBe(0)
		expect(created.err).toMatch(/shown only this once/u)
		expect(created.err).toContain('keys verify --provider cloudflare')
		const vars = envLines(created.out)
		expect(Object.keys(vars)).toStrictEqual([
			'CLOUDFLARE_STREAM_SIGNING_KEY_ID',
			'CLOUDFLARE_STREAM_SIGNING_KEY_PEM',
		])
		expect(created.out.split('\n')).toHaveLength(2)

		const listed = await run([], { ...base, ...vars })
		expect(listed.code).toBe(0)
		expect(listed.out).toContain(
			`${vars.CLOUDFLARE_STREAM_SIGNING_KEY_ID}  <- in use (CLOUDFLARE_STREAM_SIGNING_KEY_ID)`,
		)
	})

	it('verifies the configured key against a signed video, and catches a key the account lacks', async () => {
		const vars = await createKey(base)
		const env = { ...base, ...vars }
		fake.addAsset({ signedPlayback: false })
		const { assetId } = fake.addAsset({ signedPlayback: true })

		const ok = await run(['verify'], env)
		expect(ok.err).toBe('')
		expect(ok.out).toBe(
			`OK: Cloudflare Stream accepts key ${vars.CLOUDFLARE_STREAM_SIGNING_KEY_ID}. A token signed with it plays video ${assetId}.`,
		)

		// The key is deleted in Cloudflare while the app still uses it.
		const keyId = defined(vars.CLOUDFLARE_STREAM_SIGNING_KEY_ID)
		await expect(codeOf(['delete', keyId, '--force'], env)).resolves.toBe(0)
		const rejected = await run(['verify', '--video', assetId], env)
		expect(rejected.code).toBe(1)
		expect(rejected.err).toMatch(/^REJECTED: .*HTTP 401.*don't match, or the key was deleted/u)
		const list = await run(['list'], env)
		expect(list.code).toBe(1)
		expect(list.err).toMatch(/account has no such key, so signed videos won't play/u)
	})

	it('verify needs a configured key and a signed, ready video', async () => {
		await expect(errorOf(['verify'], base)).resolves.toMatch(/No signing key in this environment/u)
		const env = { ...base, ...(await createKey(base)) }
		const unsigned = fake.addAsset({ signedPlayback: false })
		await expect(errorOf(['verify'], env)).resolves.toMatch(/No signed, ready video found/u)
		await expect(errorOf(['verify', '--video', unsigned.assetId], env)).resolves.toMatch(
			/isn't signed/u,
		)
		const pending = fake.addAsset({ signedPlayback: true, status: 'processing' })
		await expect(errorOf(['verify', '--video', pending.assetId], env)).resolves.toMatch(
			/isn't ready/u,
		)
		await expect(errorOf(['verify', '--video', 'missing'], env)).resolves.toMatch(/was not found/u)
	})

	it('refuses to verify with a broken key, naming the variable without printing it', async () => {
		const env = {
			...base,
			CLOUDFLARE_STREAM_SIGNING_KEY_ID: 'k',
			CLOUDFLARE_STREAM_SIGNING_KEY_PEM: 'c2VjcmV0LXN0dWZm',
		}
		const { code, err } = await run(['verify'], env)
		expect(code).toBe(1)
		expect(err).toMatch(/CLOUDFLARE_STREAM_SIGNING_KEY_PEM.*not a valid private key/u)
		expect(err).not.toContain('c2VjcmV0LXN0dWZm')
		// Listing and creating keys still work, so the key can be replaced.
		await expect(codeOf(['list'], env)).resolves.toBe(1)
		await expect(codeOf(['create'], env)).resolves.toBe(0)
	})

	it('deletes a retired key, but not the one in use without --force', async () => {
		const old = await createKey(base)
		const next = await createKey({ ...base, ...old })
		const env = { ...base, ...next }
		const nextId = defined(next.CLOUDFLARE_STREAM_SIGNING_KEY_ID)
		const oldId = defined(old.CLOUDFLARE_STREAM_SIGNING_KEY_ID)

		const refused = await run(['delete', nextId], env)
		expect(refused.code).toBe(1)
		expect(refused.err).toMatch(/is the key this environment signs with.*--force/u)

		const deleted = await run(['delete', oldId], env)
		expect(deleted.code).toBe(0)
		expect(deleted.out).toBe(`Deleted Cloudflare Stream signing key ${oldId}.`)
		await expect(errorOf(['delete', oldId], env)).resolves.toMatch(/has no signing key/u)
		await expect(outputOf(['list'], env)).resolves.toContain('signing keys: 1')
	})

	it('explains the rotation when a key is already configured', async () => {
		const old = await createKey(base)
		const { err } = await run(['create'], { ...base, ...old })
		expect(err).toContain(`This replaces key ${defined(old.CLOUDFLARE_STREAM_SIGNING_KEY_ID)}`)
		expect(err).toMatch(/at most 24 hours/u)
		expect(err).toContain(`keys delete ${defined(old.CLOUDFLARE_STREAM_SIGNING_KEY_ID)}`)
	})
})

describe('keys command: Mux', () => {
	let fake: FakeMux
	let base: Env
	/** @description Sends Mux's delivery hosts to the fake (Mux has no delivery URL variable). */
	let toFake: typeof fetch

	beforeAll(async () => {
		fake = await new FakeMux().start()
		const o = fake.providerOptions
		base = {
			MUX_API_BASE_URL: defined(o.apiBaseUrl, 'apiBaseUrl'),
			MUX_TOKEN_ID: o.tokenId,
			MUX_TOKEN_SECRET: o.tokenSecret,
		}
		toFake = async (input, init) =>
			fetch(requestUrl(input).replace('https://stream.mux.com', `${fake.url}/stream`), init)
	})

	afterAll(async () => {
		await fake.stop()
	})

	it('creates, lists, verifies and deletes keys', async () => {
		const created = await run(['create'], base)
		expect(created.code).toBe(0)
		const vars = envLines(created.out)
		expect(Object.keys(vars)).toStrictEqual(['MUX_SIGNING_KEY_ID', 'MUX_SIGNING_KEY_PRIVATE'])
		const env = { ...base, ...vars }
		const keyId = defined(vars.MUX_SIGNING_KEY_ID)

		const listed = await run([], env)
		expect(listed.out).toMatch(new RegExp(`${keyId}  created \\d{4}-.*<- in use`, 'u'))

		const { assetId } = fake.addAsset({ signedPlayback: true })
		const ok = await run(['verify'], env, toFake)
		expect(ok.out).toBe(
			`OK: Mux accepts key ${keyId}. A token signed with it plays video ${assetId}.`,
		)

		await run(['delete', keyId, '--force'], env)
		const rejected = await run(['verify'], env, toFake)
		expect(rejected.code).toBe(1)
		expect(rejected.err).toMatch(/^REJECTED: Mux refused .*HTTP 403/u)
	})
})

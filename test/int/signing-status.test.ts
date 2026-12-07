/**
 * @description Signing status: the endpoint and server API that say how each provider signs playback
 * tokens, and who may see it. Runs against any provider's fake, with a local signing key.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getVideo } from '../../src/index.js'
import type { SigningStatus } from '../../src/types.js'
import { defined } from '../helpers/defined.js'
import { CAPABILITIES, setupTestPayload, SLUG } from '../helpers/payload.js'
import type { TestContext } from '../helpers/payload.js'
import { cleanup, json } from './_helpers.js'

let ctx: TestContext
/** @description The fake's signing key id. Bunny's token keys have none. */
let keyId: string | undefined

/** @description The `keyId` of a provider's `signingKey` option, if it has one. */
const signingKeyId = (options: object): string | undefined => {
	const key: unknown = Reflect.get(options, 'signingKey')
	const id: unknown = typeof key === 'object' && key !== null ? Reflect.get(key, 'keyId') : null
	return typeof id === 'string' ? id : undefined
}

beforeAll(async () => {
	ctx = await setupTestPayload({
		pluginOptions: { upload: { signedPlayback: true } },
		providerOptions: (fake) => {
			const signing = fake.localSigningOptions()
			keyId = signingKeyId(signing)
			return signing
		},
	})
})

afterAll(async () => {
	await cleanup(ctx)
})

const status = async (as?: 'admin' | 'editor' | 'viewer') =>
	ctx.api('GET', `/${SLUG}/signing/status`, as === undefined ? {} : { as })

const statusCode = async (as?: 'editor' | 'viewer'): Promise<number> => {
	const res = await status(as)
	return res.status
}

describe.skipIf(CAPABILITIES.signedPlayback === false)('signing status', () => {
	it('says new videos are signed on this server, with which key', async () => {
		const res = await status('admin')
		expect(res.status).toBe(200)
		expect(res.headers.get('cache-control')).toBe('private, no-store')
		const { providers } = await json<{ providers: SigningStatus[] }>(res)
		const entry = defined(providers.find((p) => p.provider === ctx.providerId))
		expect(entry).toMatchObject({ label: ctx.provider.label, mode: 'local', signsByDefault: true })
		expect(entry.keyId).toBe(keyId)
		expect(entry.help).not.toBe('')
	})

	it('is only for users who may update every video', async () => {
		await expect(statusCode('editor')).resolves.toBe(200)
		await expect(statusCode('viewer')).resolves.toBe(403)
		await expect(statusCode()).resolves.toBe(403)
	})

	it('is available from the server API', () => {
		expect(getVideo(ctx.payload).signingStatus()).toContainEqual(
			expect.objectContaining({ mode: 'local', provider: ctx.providerId }),
		)
	})
})

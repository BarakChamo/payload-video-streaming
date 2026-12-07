/**
 * @description The signing key APIs of the providers the `keys` command supports, built from the
 * environment. The API clients are built without parsing the configured key, so `list`, `create`
 * and `delete` still work while it's broken.
 */
import type { VideoProvider } from '../core/provider.js'
import { StreamClient } from '../providers/cloudflare/client.js'
import { cloudflareOptionsFromEnv } from '../providers/cloudflare/env.js'
import { cloudflareStream } from '../providers/cloudflare/provider.js'
import { MuxClient } from '../providers/mux/client.js'
import { muxOptionsFromEnv } from '../providers/mux/env.js'
import { muxVideo } from '../providers/mux/provider.js'
import { isNonEmptyString } from '../utils/guards.js'

type Env = Record<string, string | undefined>

/** @description One provider's signing keys, through its API. */
export interface SigningKeys {
	/** @description The key id this environment signs with, if any. */
	configuredKeyId?: string
	/** @description Creates a key. `secret` is its private key, shown only this once. */
	create: () => Promise<{ id: string; secret: string }>
	delete: (id: string) => Promise<void>
	id: string
	/** @description The environment variable of the key id. */
	idVariable: string
	/** @description The environment variable of the private key. */
	keyVariable: string
	label: string
	list: () => Promise<{ created?: string; id: string }[]>
	/**
	 * @description The provider built from the environment, for `verify`. Throws when the
	 * configured key can't be parsed.
	 */
	provider: () => VideoProvider
}

const PROVIDER_IDS = ['cloudflare', 'mux'] as const

const cloudflareKeys = (env: Env, doFetch: typeof fetch): null | SigningKeys => {
	const options = cloudflareOptionsFromEnv(env)
	if (options === null) {
		return null
	}
	const client = new StreamClient({
		accountId: options.accountId,
		apiBaseUrl: options.apiBaseUrl,
		apiToken: options.apiToken,
		fetch: doFetch,
	})
	return {
		configuredKeyId: options.signingKey?.keyId,
		create: async () => {
			const key = await client.createSigningKey()
			if (!isNonEmptyString(key.pem)) {
				throw new Error(`Cloudflare created key ${key.id} but returned no private key`)
			}
			return { id: key.id, secret: key.pem }
		},
		delete: async (id) => client.deleteSigningKey(id),
		id: 'cloudflare',
		idVariable: 'CLOUDFLARE_STREAM_SIGNING_KEY_ID',
		keyVariable: 'CLOUDFLARE_STREAM_SIGNING_KEY_PEM',
		label: 'Cloudflare Stream',
		list: async () => {
			const keys = await client.listSigningKeys()
			return keys.map(({ created, id }) => ({ created, id }))
		},
		provider: () => cloudflareStream({ ...options, fetch: doFetch }),
	}
}

const muxKeys = (env: Env, doFetch: typeof fetch): null | SigningKeys => {
	const options = muxOptionsFromEnv(env)
	if (options === null) {
		return null
	}
	const client = new MuxClient({
		apiBaseUrl: options.apiBaseUrl,
		fetch: doFetch,
		tokenId: options.tokenId,
		tokenSecret: options.tokenSecret,
	})
	return {
		configuredKeyId: options.signingKey?.keyId,
		create: async () => {
			const key = await client.createSigningKey()
			if (!isNonEmptyString(key.private_key)) {
				throw new Error(`Mux created key ${key.id} but returned no private key`)
			}
			return { id: key.id, secret: key.private_key }
		},
		delete: async (id) => client.deleteSigningKey(id),
		id: 'mux',
		idVariable: 'MUX_SIGNING_KEY_ID',
		keyVariable: 'MUX_SIGNING_KEY_PRIVATE',
		label: 'Mux',
		list: async () => {
			const keys = await client.listSigningKeys()
			return keys.map(({ created_at: createdAt, id }) => ({
				created: new Date(Number(createdAt) * 1000).toISOString(),
				id,
			}))
		},
		provider: () => muxVideo({ ...options, fetch: doFetch }),
	}
}

/**
 * @description The provider `--provider` names, else the only one with credentials in the
 * environment.
 */
export const chooseProvider = (
	requested: string | undefined,
	env: Env,
	doFetch: typeof fetch,
): SigningKeys => {
	const available = { cloudflare: cloudflareKeys(env, doFetch), mux: muxKeys(env, doFetch) }
	if (requested === undefined) {
		const configured = PROVIDER_IDS.flatMap((id) => available[id] ?? [])
		const [only] = configured
		if (only === undefined) {
			throw new Error(
				'No Cloudflare Stream or Mux credentials in the environment (CLOUDFLARE_* or MUX_* variables). Run this where your app runs, or load its .env first.',
			)
		}
		if (configured.length > 1) {
			throw new Error(
				`Several providers are configured: pass --provider ${configured.map((k) => k.id).join(' or ')}`,
			)
		}
		return only
	}
	if (requested === 'bunny') {
		throw new Error(
			"Bunny Stream signs with the library's token keys, which are managed in the bunny.net dashboard (Stream → your library → Security).",
		)
	}
	if (requested !== 'cloudflare' && requested !== 'mux') {
		throw new Error(`Unknown provider "${requested}". Use one of: ${PROVIDER_IDS.join(', ')}`)
	}
	const keys = available[requested]
	if (keys === null) {
		throw new Error(
			`No ${requested === 'mux' ? 'Mux credentials (MUX_TOKEN_ID, MUX_TOKEN_SECRET)' : 'Cloudflare credentials (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_API_TOKEN)'} in the environment.`,
		)
	}
	return keys
}

/**
 * @description `payload-video-streaming keys`: manages the playback signing keys of a Cloudflare
 * Stream or Mux account. Lists them (marking the one this environment uses), creates one and prints
 * its environment variables, deletes a retired one, and verifies that the provider accepts the
 * configured key by playing a signed video with a token signed locally.
 */
import type { NeutralAsset, VideoProvider } from '../core/provider.js'
import { errorMessage, isNonEmptyString } from '../utils/guards.js'
import { parseKeysArgs } from './args.js'
import type { KeysCliOptions } from './args.js'
import { chooseProvider } from './signingKeys.js'
import type { SigningKeys } from './signingKeys.js'

type Env = Record<string, string | undefined>
type Log = (line: string) => void

export interface KeysCliIO {
	env?: Env
	error?: Log
	fetch?: typeof fetch
	log?: Log
}

/** @description How many pages of videos `verify` looks through for a signed one. */
const VERIFY_SCAN_PAGES = 5

interface RunContext {
	doFetch: typeof fetch
	error: Log
	keys: SigningKeys
	log: Log
	options: KeysCliOptions
}

const command = (ctx: RunContext, args: string): string =>
	`npx payload-video-streaming keys ${args} --provider ${ctx.keys.id}`

const listKeys = async (ctx: RunContext): Promise<number> => {
	const { configuredKeyId, idVariable, label } = ctx.keys
	const keys = await ctx.keys.list()
	ctx.log(`${label} signing keys: ${keys.length}`)
	for (const { created, id } of keys) {
		const inUse = id === configuredKeyId ? `  <- in use (${idVariable})` : ''
		ctx.log(`  ${id}${isNonEmptyString(created) ? `  created ${created}` : ''}${inUse}`)
	}
	if (keys.length === 0) {
		ctx.log(`  Create one with: ${command(ctx, 'create')}`)
	}
	if (isNonEmptyString(configuredKeyId) && !keys.some((k) => k.id === configuredKeyId)) {
		ctx.error(
			`${idVariable} is ${configuredKeyId}, but the account has no such key, so signed videos won't play. Create a key with: ${command(ctx, 'create')}`,
		)
		return 1
	}
	return 0
}

const createKey = async (ctx: RunContext): Promise<number> => {
	const { configuredKeyId, idVariable, keyVariable, label } = ctx.keys
	const key = await ctx.keys.create()
	// The variables go to stdout and the notes to stderr, so `keys create >> .env` stores just the variables.
	ctx.error(`Created a ${label} signing key. Its private key is shown only this once: save it now.`)
	ctx.log(`${idVariable}=${key.id}`)
	ctx.log(`${keyVariable}=${key.secret}`)
	ctx.error(
		`Set both where your app runs and deploy, then check them with: ${command(ctx, 'verify')}`,
	)
	if (isNonEmptyString(configuredKeyId)) {
		ctx.error(
			`This replaces key ${configuredKeyId}. Once the tokens signed with it have expired (your longest token lifetime, at most 24 hours after the deploy), delete it: ${command(ctx, `delete ${configuredKeyId}`)}`,
		)
	}
	return 0
}

const deleteKey = async (ctx: RunContext, keyId: string): Promise<number> => {
	const { configuredKeyId, idVariable, label } = ctx.keys
	if (keyId === configuredKeyId && !ctx.options.force) {
		ctx.error(
			`${keyId} is the key this environment signs with (${idVariable}): deleting it breaks signed playback wherever it's still in use. Pass --force to delete it anyway.`,
		)
		return 1
	}
	const keys = await ctx.keys.list()
	if (!keys.some((k) => k.id === keyId)) {
		ctx.error(`The ${label} account has no signing key ${keyId}.`)
		return 1
	}
	await ctx.keys.delete(keyId)
	ctx.log(`Deleted ${label} signing key ${keyId}.`)
	return 0
}

/** @description Why an asset can't test a key, or null when it can. */
const unusableReason = (asset: NeutralAsset): null | string => {
	if (asset.signedPlayback !== true) {
		return "isn't signed, so it plays without checking the token"
	}
	return asset.readyToStream ? null : "isn't ready to stream yet"
}

/** @description `--video`, else the newest signed video that's ready. Null after reporting why not. */
const videoToTest = async (
	ctx: RunContext,
	provider: VideoProvider,
): Promise<NeutralAsset | null> => {
	const { video } = ctx.options
	if (isNonEmptyString(video)) {
		const asset = await provider.getAsset({ assetId: video })
		const reason = asset === null ? 'was not found' : unusableReason(asset)
		if (reason !== null) {
			ctx.error(`Video ${video} ${reason}: pass the id of a signed, ready video.`)
		}
		return reason === null ? asset : null
	}
	let cursor: string | undefined
	for (let page = 0; page < VERIFY_SCAN_PAGES && provider.listAssets !== undefined; page += 1) {
		const { assets, next } = await provider.listAssets({ cursor })
		const found = assets.find((asset) => unusableReason(asset) === null)
		if (found) {
			return found
		}
		if (next === undefined) {
			break
		}
		cursor = next
	}
	ctx.error(
		`No signed, ready video found to test with. Pass --video <id> of one, or upload one with signed playback on: ${ctx.keys.label} plays unsigned videos without checking the token.`,
	)
	return null
}

const verifyKey = async (ctx: RunContext): Promise<number> => {
	const { idVariable, keyVariable, label } = ctx.keys
	const provider = ctx.keys.provider()
	const signing = provider.playbackSigning
	if (signing?.mode !== 'local' || !isNonEmptyString(signing.keyId)) {
		ctx.error(
			`No signing key in this environment: set ${idVariable} and ${keyVariable}. Create a key with: ${command(ctx, 'create')}`,
		)
		return 1
	}
	const asset = await videoToTest(ctx, provider)
	if (asset === null) {
		return 1
	}
	const result = await provider.playback(
		{
			assetId: asset.assetId,
			duration: asset.duration,
			playbackId: asset.playbackId,
			providerData: asset.providerData,
			signedPlayback: true,
		},
		{ allowNetwork: false, expiresIn: 300, sign: true },
	)
	const url = result.urls?.hls
	if (!isNonEmptyString(url)) {
		ctx.error(`${label} returned no playback URL for video ${asset.assetId}.`)
		return 1
	}
	const res = await ctx.doFetch(url)
	await res.body?.cancel()
	if (res.ok) {
		ctx.log(
			`OK: ${label} accepts key ${signing.keyId}. A token signed with it plays video ${asset.assetId}.`,
		)
		return 0
	}
	if (res.status === 401 || res.status === 403) {
		ctx.error(
			`REJECTED: ${label} refused a token signed with key ${signing.keyId} (HTTP ${res.status}) for video ${asset.assetId}. The key id and private key don't match, or the key was deleted or belongs to another account. Check the account's keys: ${command(ctx, 'list')}`,
		)
		return 1
	}
	ctx.error(`Unexpected HTTP ${res.status} for video ${asset.assetId} from ${new URL(url).origin}.`)
	return 1
}

export const runKeys = async (argv: string[], io: KeysCliIO = {}): Promise<number> => {
	const env = io.env ?? process.env
	const log = io.log ?? ((line: string) => process.stdout.write(`${line}\n`))
	const error = io.error ?? ((line: string) => process.stderr.write(`${line}\n`))
	const doFetch = io.fetch ?? fetch
	try {
		const options = parseKeysArgs(argv)
		const ctx: RunContext = {
			doFetch,
			error,
			keys: chooseProvider(options.provider, env, doFetch),
			log,
			options,
		}
		const actions: Record<KeysCliOptions['action'], () => Promise<number>> = {
			create: async () => createKey(ctx),
			delete: async () => deleteKey(ctx, options.keyId ?? ''),
			list: async () => listKeys(ctx),
			verify: async () => verifyKey(ctx),
		}
		return await actions[options.action]()
	} catch (error_) {
		error(errorMessage(error_))
		return 1
	}
}

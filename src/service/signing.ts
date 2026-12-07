import type { Payload, PayloadRequest, Where } from 'payload'

import type { NeutralAsset, ProviderRef, VideoProvider } from '../core/provider.js'
import type { VideoService } from '../service.js'
import type { SigningStatus, VideoDoc } from '../types.js'
import { updateDocSilently } from './docs.js'
import { PKG, refOf, untyped } from './shared.js'

export const signedFor = (
	service: VideoService,
	provider: VideoProvider,
	requested?: boolean,
): boolean => {
	if (provider.capabilities.signedPlayback === 'video') {
		return requested ?? service.options.upload.signedPlayback
	}
	if (provider.capabilities.signedPlayback === false) {
		return false
	}
	return provider.signsPlayback ?? service.options.upload.signedPlayback
}

/**
 * @description Brings an asset's signing in line with its provider's setting (`signedFor`), for videos created
 * before the setting changed. Providers that sign per library (Bunny) already match.
 */
export const reconcileSigning = async (
	service: VideoService,
	provider: VideoProvider,
	asset: NeutralAsset,
	ref: ProviderRef,
	req: PayloadRequest,
): Promise<NeutralAsset> => {
	if (provider.capabilities.signedPlayback !== 'library') {
		return asset
	}
	const wanted = service.signedFor(provider)
	if (Boolean(asset.signedPlayback) === wanted) {
		return asset
	}
	try {
		return (
			(await provider.updateAsset(
				{ ...ref, assetId: asset.assetId },
				{ signedPlayback: wanted },
				{ duration: asset.duration },
			)) ?? asset
		)
	} catch (error) {
		req.payload.logger.warn({
			error,
			msg: `[${PKG}] could not ${wanted ? 'sign' : 'unsign'} ${provider.label} video ${asset.assetId}`,
		})
		return asset
	}
}

const signingMismatch = (wanted: boolean): Where =>
	wanted
		? { or: [{ signedPlayback: { equals: false } }, { signedPlayback: { exists: false } }] }
		: { signedPlayback: { equals: true } }

/** @description Updates one video's signing. Resolves whether it worked. */
const applyVideoSigning = async (
	service: VideoService,
	provider: VideoProvider,
	doc: VideoDoc,
	wanted: boolean,
	req: PayloadRequest,
): Promise<boolean> => {
	try {
		const asset = await provider.updateAsset(
			refOf(doc),
			{ signedPlayback: wanted },
			{ duration: doc.duration },
		)
		await (asset
			? service.applyAsset(provider, asset, req, doc)
			: updateDocSilently(service.collectionSlug, doc.id, { signedPlayback: wanted }, req))
		return true
	} catch (error) {
		req.payload.logger.warn({
			error,
			msg: `[${PKG}] could not update the signing of video ${doc.id}`,
		})
		return false
	}
}

export const applySigning = async (
	service: VideoService,
	limit: number,
	req: PayloadRequest,
): Promise<{ failed: number; updated: number }> => {
	let updated = 0
	let failed = 0
	const libraryProviders = service.providers.all.filter(
		(provider) => provider.capabilities.signedPlayback === 'library',
	)
	for (const provider of libraryProviders) {
		const wanted = service.signedFor(provider)
		const { docs } = await req.payload.find({
			collection: untyped(service.collectionSlug),
			depth: 0,
			limit,
			overrideAccess: true,
			req,
			where: {
				and: [
					{ provider: { equals: provider.id } },
					{ assetId: { exists: true } },
					signingMismatch(wanted),
				],
			},
		})
		const found: VideoDoc[] = docs
		for (const doc of found) {
			if (await applyVideoSigning(service, provider, doc, wanted, req)) {
				updated += 1
			} else {
				failed += 1
			}
		}
	}
	return { failed, updated }
}

/** @description How each provider that supports signed playback signs its tokens. */
export const signingStatus = (service: VideoService): SigningStatus[] =>
	service.providers.all.flatMap((provider) =>
		provider.playbackSigning && provider.capabilities.signedPlayback !== false
			? [
					{
						label: provider.label,
						provider: provider.id,
						signsByDefault: signedFor(service, provider),
						...provider.playbackSigning,
					},
				]
			: [],
	)

/**
 * @description What's wrong with a provider's signing, for the startup log: null when its videos
 * aren't signed or are signed locally.
 */
export const signingProblem = (status: SigningStatus): null | string => {
	if (!status.signsByDefault || status.mode === 'local') {
		return null
	}
	return status.mode === 'api'
		? `${status.label} videos are signed through its rate-limited token API: every signed URL is one API call, and the admin shows no thumbnails for signed videos. ${status.help}`
		: `${status.label} videos are signed, but there's no signing key, so they won't play. ${status.help}`
}

/**
 * @description Logs every provider whose signed videos won't play, or are signed through a
 * rate-limited API.
 */
export const logSigningProblems = (service: VideoService, payload: Payload): void => {
	for (const status of signingStatus(service)) {
		const problem = signingProblem(status)
		if (problem !== null && status.mode === 'none') {
			payload.logger.error(`[${PKG}] ${problem}`)
		} else if (problem !== null) {
			payload.logger.warn(`[${PKG}] ${problem}`)
		}
	}
}

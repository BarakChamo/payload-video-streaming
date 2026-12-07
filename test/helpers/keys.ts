import { generateKeyPair } from 'node:crypto'
import { promisify } from 'node:util'

import { generateRsaKeyPair } from '../../src/testing/shared/http.js'

/** @description A fresh RSA private key as a base64-encoded PEM, the form Cloudflare and Mux return. */
export const base64Pem = (): string =>
	Buffer.from(
		generateRsaKeyPair().privateKey.export({ format: 'pem', type: 'pkcs1' }).toString(),
	).toString('base64')

const generateKeyPairAsync = promisify(generateKeyPair)

/** @description A fresh P-256 private key as a PEM: a key that isn't RSA. */
export const ecPem = async (): Promise<string> => {
	const { privateKey } = await generateKeyPairAsync('ec', { namedCurve: 'P-256' })
	return privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
}

/** @description The message `fn` throws, or `''` when it doesn't throw. */
export const thrownMessage = (fn: () => unknown): string => {
	try {
		fn()
	} catch (error) {
		return error instanceof Error ? error.message : String(error)
	}
	return ''
}

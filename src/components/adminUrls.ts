const trimSlashes = (path: string): string => path.replace(/\/+$/u, '')

const originOf = (serverURL: string): string => {
	if (serverURL === '') {
		return ''
	}
	try {
		return new URL(serverURL).origin
	} catch {
		return trimSlashes(serverURL)
	}
}

/**
 * @description The admin's REST API and admin-panel bases, built like Payload's own
 * `formatAdminURL`: the origin of `serverURL`, then the Next.js `basePath`, then the route. A route
 * of `/` adds nothing, so links never start with `//` (a protocol-relative address).
 */
export const adminUrls = ({
	adminRoute = '/admin',
	apiRoute = '/api',
	basePath = '',
	serverURL = '',
}: {
	adminRoute?: string
	apiRoute?: string
	basePath?: string
	serverURL?: string
}): { admin: string; api: string } => {
	const base = `${originOf(serverURL)}${trimSlashes(basePath)}`
	return { admin: `${base}${trimSlashes(adminRoute)}`, api: `${base}${trimSlashes(apiRoute)}` }
}

/**
 * @description The Next.js `basePath`, which Payload's `withPayload` inlines into the client bundle as
 * `NEXT_BASE_PATH` (Payload 3 and 4).
 */
// oxlint-disable-next-line node/no-process-env -- Next inlines only the literal `process.env.NEXT_BASE_PATH` into client bundles
export const nextBasePath = (): string => process.env.NEXT_BASE_PATH ?? ''

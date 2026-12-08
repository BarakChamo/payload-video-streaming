'use client'

import { useConfig } from '@payloadcms/ui'
import { useMemo } from 'react'

import { adminUrls, nextBasePath } from './adminUrls.js'
import { createPluginApi } from './api.js'
import type { PluginApi } from './api.js'

/**
 * @description The parts of the client config read here, as optional: their presence differs across
 * Payload versions.
 */
interface ConfigRoutes {
	config: { routes?: { admin?: string; api?: string }; serverURL?: string }
}

/**
 * @description Resolves the REST API and admin bases from the Payload client config and the Next.js
 * `basePath` (works on v3 and v4).
 */
export const usePluginApi = (collectionSlug: string): { adminRoute: string; api: PluginApi } => {
	const { config }: ConfigRoutes = useConfig()
	const urls = adminUrls({
		adminRoute: config.routes?.admin,
		apiRoute: config.routes?.api,
		basePath: nextBasePath(),
		serverURL: config.serverURL,
	})
	const api = useMemo(() => createPluginApi(urls.api, collectionSlug), [urls.api, collectionSlug])
	return { adminRoute: urls.admin, api }
}

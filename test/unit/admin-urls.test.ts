import { afterEach, describe, expect, it, vi } from 'vitest'

import { adminUrls, nextBasePath } from '../../src/components/adminUrls.js'

describe('adminUrls', () => {
	it('uses the default routes, relative to the current origin', () => {
		expect(adminUrls({})).toStrictEqual({ admin: '/admin', api: '/api' })
	})

	// Issue #14: a Next.js basePath was left out, so every admin call answered 404.
	// @lat: [[tests#Admin#Admin URLs include the Next.js basePath]]
	it('puts the Next.js basePath before the API and admin routes', () => {
		expect(adminUrls({ basePath: '/cms' })).toStrictEqual({ admin: '/cms/admin', api: '/cms/api' })
	})

	it('never links to `//collections` when the admin is at the root', () => {
		const urls = adminUrls({ adminRoute: '/', basePath: '/admin' })
		expect(urls).toStrictEqual({ admin: '/admin', api: '/admin/api' })
		expect(`${adminUrls({ adminRoute: '/' }).admin}/collections/videos/1`).toBe(
			'/collections/videos/1',
		)
	})

	it('takes the origin of serverURL, like Payload, and custom routes', () => {
		expect(
			adminUrls({
				adminRoute: '/panel/',
				apiRoute: '/rest',
				basePath: '/cms/',
				serverURL: 'https://example.com/ignored/',
			}),
		).toStrictEqual({ admin: 'https://example.com/cms/panel', api: 'https://example.com/cms/rest' })
	})
})

describe('nextBasePath', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('reads the basePath Payload inlines as NEXT_BASE_PATH, or none', () => {
		vi.stubEnv('NEXT_BASE_PATH', '/cms')
		expect(nextBasePath()).toBe('/cms')
		vi.unstubAllEnvs()
		vi.stubEnv('NEXT_BASE_PATH', undefined)
		expect(nextBasePath()).toBe('')
	})
})

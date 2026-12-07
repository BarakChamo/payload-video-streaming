'use client'

import React, { useEffect, useState } from 'react'

import './styles.css'

export type SetupTone = 'error' | 'muted' | 'success' | 'warning'

/**
 * @description Loads a per-provider status list (`GET /webhooks/status`, `/signing/status`). Null
 * while loading, and when the user has no access or the server is older.
 */
export const useProviderStatuses = <T,>(load: () => Promise<{ providers: T[] }>): null | T[] => {
	const [statuses, setStatuses] = useState<null | T[]>(null)
	useEffect(() => {
		let cancelled = false
		load()
			.then(({ providers }) => {
				if (!cancelled) {
					setStatuses(providers)
				}
			})
			.catch(() => {
				// No access, or an older server: show nothing.
			})
		return () => {
			cancelled = true
		}
	}, [load])
	return statuses
}

/** @description The stack of setup rows above the videos list. Renders nothing without rows. */
export function SetupStatusList({
	children,
	testId,
}: {
	children: React.ReactNode[]
	testId: string
}): React.JSX.Element | null {
	if (children.length === 0) {
		return null
	}
	return (
		<div className="pvs-stack" data-testid={testId} style={{ gap: 'calc(var(--pvs-space) * 0.4)' }}>
			{children}
		</div>
	)
}

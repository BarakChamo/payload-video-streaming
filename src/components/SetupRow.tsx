'use client'

import React from 'react'

import type { SetupTone } from './SetupStatus.js'
import { withCode } from './ui.js'

import './styles.css'

/**
 * @description One provider's line of setup status (webhooks, signing): a colored summary that
 * opens to the details and how to fix it.
 */
export function SetupRow({
	action,
	children,
	line,
	provider,
	tone,
}: {
	/** @description The muted label after the line, e.g. "Details". */
	action: string
	children: React.ReactNode
	line: string
	provider: string
	tone: SetupTone
}): React.JSX.Element {
	return (
		<details className="pvs-setup" data-provider={provider} data-tone={tone}>
			<summary>
				<span className={tone === 'muted' ? 'pvs-muted' : `pvs-setup__state--${tone}`}>
					{withCode(line)}
				</span>{' '}
				<span className="pvs-muted">{action}</span>
			</summary>
			<div className="pvs-setup__body pvs-muted">{children}</div>
		</details>
	)
}

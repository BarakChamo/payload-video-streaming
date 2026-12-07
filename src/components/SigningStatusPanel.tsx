'use client'

import React from 'react'

import type { SigningStatus } from '../types.js'
import type { PluginApi } from './api.js'
import { SetupRow } from './SetupRow.js'
import type { SetupTone } from './SetupStatus.js'
import { SetupStatusList, useProviderStatuses } from './SetupStatus.js'
import { withCode } from './ui.js'
import type { VideoT } from './useT.js'
import { useT } from './useT.js'

/** @description One line per provider: where its playback tokens are signed. */
const describe = (t: VideoT, s: SigningStatus): { text: string; tone: SetupTone } => {
	if (s.mode === 'local') {
		return {
			text:
				s.keyId === undefined
					? t('payload-video-streaming:signingLocal')
					: t('payload-video-streaming:signingLocalKey', { keyId: s.keyId }),
			tone: 'success',
		}
	}
	return s.mode === 'api'
		? { text: t('payload-video-streaming:signingApi'), tone: 'warning' }
		: { text: t('payload-video-streaming:signingNone'), tone: 'error' }
}

/**
 * @description How each provider whose videos are signed signs its playback tokens, above the
 * videos list: warns when tokens come from a rate-limited API or can't be signed at all. Hidden
 * from users who can't manage every video.
 */
export function SigningStatusPanel({ api }: { api: PluginApi }): React.JSX.Element | null {
	const t = useT()
	const statuses = useProviderStatuses(api.signingStatus)
	return (
		<SetupStatusList testId="video-signing-status">
			{(statuses ?? [])
				.filter((s) => s.signsByDefault)
				.map((s) => {
					const { text, tone } = describe(t, s)
					const local = s.mode === 'local'
					return (
						<SetupRow
							action={
								local
									? t('payload-video-streaming:setupDetails')
									: t('payload-video-streaming:setupSetUp')
							}
							key={s.provider}
							line={t('payload-video-streaming:signingLine', { provider: s.label, state: text })}
							provider={s.provider}
							tone={tone}
						>
							<span>{withCode(s.help)}</span>
						</SetupRow>
					)
				})}
		</SetupStatusList>
	)
}

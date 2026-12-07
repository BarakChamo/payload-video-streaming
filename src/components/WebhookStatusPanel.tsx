'use client'

import { CopyToClipboard } from '@payloadcms/ui'
import React from 'react'

import type { WebhookStatus } from '../types.js'
import type { PluginApi } from './api.js'
import { SetupRow } from './SetupRow.js'
import type { SetupTone } from './SetupStatus.js'
import { SetupStatusList, useProviderStatuses } from './SetupStatus.js'
import { withCode } from './ui.js'
import type { VideoT } from './useT.js'
import { useT } from './useT.js'

const ago = (t: VideoT, iso: string): string => {
	const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
	if (seconds < 60) {
		return t('payload-video-streaming:agoJustNow')
	}
	const minutes = Math.round(seconds / 60)
	if (minutes < 60) {
		return t('payload-video-streaming:agoMinutes', { count: minutes })
	}
	const hours = Math.round(minutes / 60)
	return hours < 48
		? t('payload-video-streaming:agoHours', { count: hours })
		: t('payload-video-streaming:agoDays', { count: Math.round(hours / 24) })
}

/** @description One line per provider: what its webhook is doing, and how to fix or set it up. */
const describe = (t: VideoT, s: WebhookStatus): { text: string; tone: SetupTone } => {
	if (!s.configured) {
		return { text: t('payload-video-streaming:webhookOff'), tone: 'muted' }
	}
	const rejection = s.lastRejection
	if (rejection && (!s.lastDelivery || rejection.at > s.lastDelivery.at)) {
		const hint =
			rejection.status === 401 && s.setup
				? ` ${t('payload-video-streaming:webhookCheckSecret', { location: s.setup.secretLocation, secret: s.setup.secret })}`
				: ''
		const refused = t('payload-video-streaming:webhookRefused', {
			ago: ago(t, rejection.at),
			reason: rejection.reason,
		})
		return { text: `${refused}${hint}`, tone: 'error' }
	}
	if (s.lastDelivery) {
		return {
			text: t('payload-video-streaming:webhookWorking', { ago: ago(t, s.lastDelivery.at) }),
			tone: 'success',
		}
	}
	return { text: t('payload-video-streaming:webhookWaiting'), tone: 'warning' }
}

/**
 * @description Webhook setup and health for each provider, above the videos list. Hidden from users
 * who can't manage every video.
 */
export function WebhookStatusPanel({ api }: { api: PluginApi }): React.JSX.Element | null {
	const t = useT()
	const statuses = useProviderStatuses(api.webhookStatus)
	return (
		<SetupStatusList testId="video-webhook-status">
			{(statuses ?? [])
				.filter((s) => s.supported)
				.map((s) => {
					const { text, tone } = describe(t, s)
					return (
						<SetupRow
							action={
								s.configured
									? t('payload-video-streaming:setupDetails')
									: t('payload-video-streaming:setupSetUp')
							}
							key={s.provider}
							line={t('payload-video-streaming:webhookLine', { provider: s.label, state: text })}
							provider={s.provider}
							tone={tone}
						>
							<div className="pvs-actions">
								<span>{t('payload-video-streaming:webhookUrl')}</span>
								<code data-testid="video-webhook-url">{s.url}</code>
								<CopyToClipboard
									successMessage={t('payload-video-streaming:copied')}
									value={s.url}
								/>
							</div>
							{s.url.startsWith('/') && (
								<span>{withCode(t('payload-video-streaming:webhookServerUrl'))}</span>
							)}
							{s.setup && (
								<ol className="pvs-setup__steps">
									{s.setup.steps.map((step) => (
										<li key={step}>{withCode(step)}</li>
									))}
								</ol>
							)}
							<span>{withCode(t('payload-video-streaming:webhookLocalhost'))}</span>
						</SetupRow>
					)
				})}
		</SetupStatusList>
	)
}

import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import type { InstalledApplication } from '@/entities/application'
import { request } from '@/shared/api'
import { formatBytes } from '@/shared/lib'
import { buttonClassName, PillButton, TextField, TonalSurface } from '@/shared/ui'

import { findTopics, type HouseholdTopic } from './matching'

interface Props {
  availableBytes?: number
  applications?: InstalledApplication[]
  close: () => void
}

function result(topic: HouseholdTopic, { availableBytes, applications }: Props, admin: boolean) {
  if (topic === 'storage')
    return {
      title: 'Data space',
      description:
        availableBytes === undefined
          ? 'Current available data space could not be confirmed.'
          : formatBytes(availableBytes) + ' available on the data filesystem.',
      to: '/settings?section=storage',
      action: 'Review storage',
    }
  if (topic === 'apps') {
    if (!admin)
      return {
        title: 'Application status',
        description: 'Ask the server owner to review application failures.',
      }
    const failed = applications?.filter((app) => app.status === 'failed').length
    return {
      title: 'Application status',
      description:
        failed === undefined
          ? 'Current application status could not be confirmed.'
          : failed === 0
            ? 'No failed apps reported by the registry. This is not a health check.'
            : failed + ' installed app(s) reported failed.',
      to: '/settings?section=apps',
      action: 'Review apps',
    }
  }
  // The existing global registry response has no participant identity.
  // Even an idle successful response cannot prove that its effective grants
  // belong to the current account after a session change.
  return {
    title: 'Last Backup',
    description:
      'The last backup and an authorized Backup destination could not be confirmed here.',
  }
}

export function HouseholdCommandSearch(props: Props) {
  const form = useRef<HTMLFormElement>(null)
  const focusedAction = useRef<HTMLAnchorElement | null>(null)
  const [input, setInput] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  const confirmed = session.isSuccess && session.fetchStatus === 'idle'
  const admin = confirmed && session.data.role === 'admin'
  const topics = submitted === null ? [] : findTopics(submitted)
  const results = topics.map((topic) =>
    result(topic, confirmed ? props : { close: props.close }, admin),
  )
  // Focus is captured before a render can remove the action; a layout check
  // runs before Radix's deferred focus recovery. Never move focus if another
  // control already owns it, or if the disclosure was closed.
  useLayoutEffect(() => {
    const previous = focusedAction.current
    if (!previous || previous.isConnected) return
    focusedAction.current = null
    if (document.activeElement === document.body) {
      form.current?.querySelector('input')?.focus()
    }
  })
  return (
    <div
      className="space-y-3"
      onFocusCapture={(event) => {
        focusedAction.current = event.target instanceof HTMLAnchorElement ? event.target : null
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget) focusedAction.current = null
      }}
    >
      <p className="text-body-small text-on-surface-variant">
        Find existing information and screens. Nothing is executed or saved.
      </p>
      <form
        ref={form}
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          setSubmitted(input)
        }}
      >
        <TextField
          label="Search household commands"
          value={input}
          maxLength={240}
          onChange={(event) => {
            setInput(event.target.value)
            setSubmitted(null)
          }}
          placeholder="Free space / Сколько места"
        />
        <div className="flex flex-wrap gap-2">
          <PillButton type="submit" tone="primary">
            Search
          </PillButton>
          <PillButton
            type="button"
            onClick={() => {
              setInput('')
              setSubmitted(null)
            }}
          >
            Clear
          </PillButton>
        </div>
      </form>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Example searches">
        {['Сколько места?', 'Что не работает?', 'Когда последний бэкап?'].map((example) => (
          <PillButton
            key={example}
            type="button"
            lang="ru"
            tone="quiet"
            onClick={() => {
              setInput(example)
              setSubmitted(example)
            }}
          >
            {example}
          </PillButton>
        ))}
      </div>
      <p role="status" className="text-body-small">
        {submitted === null
          ? 'Choose an example or enter a search.'
          : results.length
            ? results.length + ' matching topic(s)'
            : 'No matching topic. Try free space, Backup, or app status.'}
      </p>
      {results.map((item) => (
        <TonalSurface key={item.title} role="group" aria-label={item.title} className="space-y-2">
          <h3 className="text-title-medium font-semibold">{item.title}</h3>
          <p className="text-body-small">{item.description}</p>
          {confirmed && item.to && item.action && (
            <Link
              to={item.to}
              onClick={props.close}
              className={buttonClassName({ tone: 'quiet', className: 'underline' })}
            >
              {item.action}
            </Link>
          )}
        </TonalSurface>
      ))}
    </div>
  )
}

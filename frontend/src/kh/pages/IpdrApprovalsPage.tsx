// Report approvals: IPDR, CDR and Case reports are requested, then approved or rejected by a supervisor/administrator of the
// station or a super admin, before they can be downloaded. This page lists what waits for the person's decision and what they
// asked for. IPDR reports come from the IPDR service (a token from /api/ipdr/embed-token, as the IPDR screen); CDR and Case
// reports from /api/v1/report-approvals (owner request 2026-12-22). The rules are enforced by the servers, this page only
// shows the buttons they say are allowed.

import { Alert, Badge, Button, Group, Loader, Modal, Paper, Stack, Table, Tabs, Text, Textarea } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, tokenStore } from '../../api/client'
import { useAuth } from '../../auth/useAuth'
import { PageHeader } from '../ui'
import { formatWhen } from '../time'

interface EmbedToken {
  token: string
  url: string
}

interface ReportRow {
  export_id: string
  origin: 'ipdr' | 'kh' // which server keeps it: the IPDR service, or Knight Hawk (CDR and Case reports)
  label: string // IPDR REPORT, CDR REPORT or CASE REPORT
  detail: string // what kind of report, its format and size
  case_ref: string
  created_by: string
  requested_role: string | null
  created_at: string
  source: string
  format: string
  rows: number | null
  justification: string
  approval_status: 'pending' | 'approved' | 'rejected'
  decided_by: string | null
  decision_reason: string | null
  resubmit_note: string | null
  files: { name: string }[]
  can_decide: boolean
  can_download: boolean
  can_resubmit: boolean
}

const STATUS_LOOK = { pending: { label: 'Waiting for approval', color: 'yellow' }, approved: { label: 'Approved', color: 'green' }, rejected: { label: 'Rejected', color: 'red' } } as const
const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin', administrator: 'Administrator', supervisor: 'Supervisor', investigator: 'Investigator', sub_investigator: 'Sub-investigator',
}

function useIpdr() {
  const session = useRef<EmbedToken | null>(null)
  return useCallback(async (path: string, init: RequestInit = {}) => {
    if (!session.current) session.current = await apiFetch<EmbedToken>('/ipdr/embed-token')
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${session.current.token}`)
    if (init.body) headers.set('Content-Type', 'application/json')
    const response = await fetch(`${session.current.url}/api/v1${path}`, { ...init, headers })
    if (!response.ok) {
      const payload = await response.json().catch(() => null)
      throw new Error(typeof payload?.detail === 'string' ? payload.detail : `Request failed (${response.status})`)
    }
    return response
  }, [])
}

/** Knight Hawk's own report approvals (CDR and Case reports): JSON, or the raw response for a file. */
async function khCall(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api/v1/report-approvals${path}`, { ...init, headers })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : `Request failed (${response.status})`)
  }
  return response
}

/** The file name the server gave the download (Content-Disposition), if any. */
function serverName(response: Response): string | null {
  const header = response.headers.get('Content-Disposition') ?? ''
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star) return decodeURIComponent(star[1])
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? null
}

const IPDR_SOURCE: Record<string, string> = { case_report: 'Case report' }

/** An IPDR export as a row of this page. */
function fromIpdr(r: Omit<ReportRow, 'origin' | 'label' | 'detail'> & { source: string }): ReportRow {
  return { ...r, origin: 'ipdr', label: 'IPDR REPORT', detail: `${IPDR_SOURCE[r.source] ?? r.source.replace(/_/g, ' ')} · ${r.format.toUpperCase()} · ${r.rows} rows` }
}

interface KhRow {
  id: string
  label: string
  subtitle: string
  file_name: string
  format: string
  rows: number | null
  case_ref: string
  created_by: string
  requested_role: string | null
  created_at: string
  justification: string
  approval_status: 'pending' | 'approved' | 'rejected'
  decided_by: string | null
  decision_reason: string | null
  resubmit_note: string | null
  can_decide: boolean
  can_download: boolean
  can_resubmit: boolean
}

/** A CDR or Case report request as a row of this page. */
function fromKh(r: KhRow): ReportRow {
  return {
    export_id: r.id, origin: 'kh', label: r.label, detail: `${r.subtitle} · ${r.format.toUpperCase()}${r.rows !== null ? ` · ${r.rows} rows` : ''}`,
    case_ref: r.case_ref, created_by: r.created_by, requested_role: r.requested_role, created_at: r.created_at, source: r.file_name,
    format: r.format, rows: r.rows, justification: r.justification, approval_status: r.approval_status, decided_by: r.decided_by,
    decision_reason: r.decision_reason, resubmit_note: r.resubmit_note, files: [{ name: r.file_name }], can_decide: r.can_decide,
    can_download: r.can_download, can_resubmit: r.can_resubmit,
  }
}

const newestFirst = (a: ReportRow, b: ReportRow) => b.created_at.localeCompare(a.created_at)

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function IpdrApprovalsPage() {
  const { user } = useAuth()
  const call = useIpdr()
  const [waiting, setWaiting] = useState<ReportRow[] | null>(null)
  const [mine, setMine] = useState<ReportRow[] | null>(null)
  const [approved, setApproved] = useState<ReportRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<{ kind: 'reject' | 'resubmit' | 'delete'; row: ReportRow } | null>(null)
  const [text, setText] = useState('')
  const canRequest = user !== null && !['analyst', 'viewer'].includes(user.org_role)
  const canDecide = user !== null && ['super_admin', 'administrator', 'supervisor'].includes(user.org_role)

  const load = useCallback(async () => {
    // Each list from both servers; one server failing does not hide the other's reports.
    const problems: string[] = []
    const both = async (query: string): Promise<ReportRow[]> => {
      const [ipdr, kh] = await Promise.allSettled([
        call(`/exports${query}`).then(async (r) => ((await r.json()) as Parameters<typeof fromIpdr>[0][]).map(fromIpdr)),
        khCall(query).then(async (r) => ((await r.json()) as KhRow[]).map(fromKh)),
      ])
      if (ipdr.status === 'rejected') problems.push(`IPDR reports: ${(ipdr.reason as Error).message}`)
      if (kh.status === 'rejected') problems.push(`CDR and Case reports: ${(kh.reason as Error).message}`)
      return [...(ipdr.status === 'fulfilled' ? ipdr.value : []), ...(kh.status === 'fulfilled' ? kh.value : [])].sort(newestFirst)
    }
    const pending = canDecide ? await both('?status=pending') : []
    setWaiting(pending.filter((r) => r.can_decide))
    setMine(await both('?mine=true'))
    setApproved((await both('?status=approved')).filter((r) => r.can_download))
    setError(problems.length ? [...new Set(problems)].join(' · ') : null)
  }, [call, canDecide])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => void load(), 30_000) // new requests show up without a reload
    return () => window.clearInterval(id)
  }, [load])

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await work()
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const pick = (r: ReportRow) => (r.files.find((f) => f.name.toLowerCase().endsWith('.pdf')) ?? r.files[0])?.name
  const open = (r: ReportRow, route: 'review' | 'files') =>
    run(async () => {
      const name = pick(r)
      if (!name) throw new Error('This report has no file.')
      const response = r.origin === 'kh'
        ? await khCall(`/${r.export_id}/${route === 'files' ? 'file' : 'review'}`)
        : await call(`/exports/${r.export_id}/${route}/${encodeURIComponent(name)}`)
      // Saved under the name the server gives it, e.g. KH-2026-0007-IPDR-REPORT-0001-v1.pdf
      save(await response.blob(), serverName(response) ?? `${r.case_ref}-${name}`)
    })
  // One action on either server: IPDR's /exports/{id}/{action}, Knight Hawk's /report-approvals/{id}/{action}.
  const post = (r: ReportRow, action: string, body: unknown) =>
    r.origin === 'kh'
      ? khCall(`/${r.export_id}/${action}`, { method: 'POST', body: JSON.stringify(body) })
      : call(`/exports/${r.export_id}/${action}`, { method: 'POST', body: JSON.stringify(body) })
  const approve = (r: ReportRow) => run(() => post(r, 'approve', {}))
  const submitDialog = () => {
    if (!dialog) return
    const { kind, row } = dialog
    void run(async () => {
      await post(row, kind, kind === 'resubmit' ? { note: text } : { reason: text })
      setDialog(null)
      setText('')
    })
  }

  const table = (rows: ReportRow[], actions: (r: ReportRow) => React.ReactNode, showOwner: boolean) => (
    <Table withTableBorder verticalSpacing="sm" fz="sm">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Case</Table.Th>
          <Table.Th>Report</Table.Th>
          {showOwner && <Table.Th>Requested by</Table.Th>}
          <Table.Th>Requested</Table.Th>
          <Table.Th>Why</Table.Th>
          <Table.Th>Status</Table.Th>
          <Table.Th />
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((r) => (
          <Table.Tr key={`${r.origin}-${r.export_id}`}>
            <Table.Td>{r.case_ref}</Table.Td>
            <Table.Td>
              <Text size="sm" fw={600}>{r.label}</Text>
              <Text size="xs" c="dimmed">{r.detail}</Text>
            </Table.Td>
            {showOwner && <Table.Td>{r.created_by}{r.requested_role ? ` (${ROLE_LABEL[r.requested_role] ?? r.requested_role})` : ''}</Table.Td>}
            <Table.Td>{formatWhen(r.created_at)}</Table.Td>
            <Table.Td maw={260}>
              <Text size="sm" lineClamp={3}>{r.justification}</Text>
              {r.resubmit_note && <Text size="xs" c="dimmed">Sent again: {r.resubmit_note}</Text>}
            </Table.Td>
            <Table.Td>
              <Badge color={STATUS_LOOK[r.approval_status].color} variant="light">{STATUS_LOOK[r.approval_status].label}</Badge>
              {r.approval_status === 'rejected' && r.decision_reason && <Text size="xs" c="dimmed">{r.decided_by}: {r.decision_reason}</Text>}
              {r.approval_status === 'approved' && r.decided_by && <Text size="xs" c="dimmed">by {r.decided_by}</Text>}
            </Table.Td>
            <Table.Td><Group gap="xs" justify="flex-end" wrap="nowrap">{actions(r)}</Group></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )

  const canDelete = (r: ReportRow) => user !== null && (user.org_role === 'super_admin' || r.created_by === user.username)
  // The server verifies the signature and the file hashes on every download, so there is no separate Verify step.
  const fileActions = (r: ReportRow) => (
    <>
      <Button size="xs" disabled={busy} onClick={() => void open(r, 'files')}>Download</Button>
      {canDelete(r) && <Button size="xs" color="red" variant="subtle" disabled={busy} onClick={() => { setText(''); setDialog({ kind: 'delete', row: r }) }}>Delete</Button>}
    </>
  )
  const empty = (text: string) => <Text c="dimmed" size="sm" py="md">{text}</Text>

  return (
    <Stack gap="md">
      <PageHeader eyebrow="IPDR, CDR and Case reports" title="Report approvals">
        <Text size="sm" c="dimmed">
          An IPDR, CDR or Case report is requested first. A Supervisor or Administrator of the station (or a Super Admin) approves it, and only then can it be downloaded.
          A Supervisor’s report is approved by a Super Admin.
        </Text>
      </PageHeader>
      {error && <Alert color="red" icon={<IconAlertTriangle size={18} />} title="Something went wrong">{error}</Alert>}
      <Paper withBorder p="md" radius="md">
        <Tabs defaultValue={canDecide ? 'waiting' : canRequest ? 'mine' : 'approved'}>
          <Tabs.List mb="md">
            {canDecide && <Tabs.Tab value="waiting">Waiting for my decision{waiting ? ` (${waiting.length})` : ''}</Tabs.Tab>}
            {canRequest && <Tabs.Tab value="mine">My requests</Tabs.Tab>}
            <Tabs.Tab value="approved">Approved reports{approved ? ` (${approved.length})` : ''}</Tabs.Tab>
          </Tabs.List>
          {canDecide && (
            <Tabs.Panel value="waiting">
              {waiting === null ? <Loader size="sm" /> : waiting.length === 0 ? empty('Nothing is waiting for your decision.') : table(waiting, (r) => (
                <>
                  <Button size="xs" variant="default" disabled={busy} onClick={() => void open(r, 'review')}>Review</Button>
                  <Button size="xs" color="green" disabled={busy} onClick={() => void approve(r)}>Approve</Button>
                  <Button size="xs" color="red" variant="light" disabled={busy} onClick={() => { setText(''); setDialog({ kind: 'reject', row: r }) }}>Reject</Button>
                </>
              ), true)}
            </Tabs.Panel>
          )}
          <Tabs.Panel value="approved">
            {approved === null ? <Loader size="sm" /> : approved.length === 0 ? empty('No approved report is available to you yet.') : table(approved, fileActions, true)}
          </Tabs.Panel>
          <Tabs.Panel value="mine">
            {mine === null ? <Loader size="sm" /> : mine.length === 0 ? empty('You have not requested any report yet. Request one from IPDR Analysis (Exports tab), CDR Analysis (Report) or a case (Reports tab).') : table(mine, (r) => (
              <>
                {r.approval_status === 'approved' && r.can_download && fileActions(r)}
                {r.can_resubmit && <Button size="xs" variant="light" disabled={busy} onClick={() => { setText(''); setDialog({ kind: 'resubmit', row: r }) }}>Fix and send again</Button>}
              </>
            ), false)}
          </Tabs.Panel>
        </Tabs>
      </Paper>
      <Modal opened={dialog !== null} onClose={() => setDialog(null)} title={dialog?.kind === 'reject' ? 'Reject this report' : dialog?.kind === 'delete' ? 'Delete this report' : 'Send this report again'} centered>
        <Stack>
          <Textarea
            label={dialog?.kind === 'reject' ? 'Why is it rejected? (the requester sees this)' : dialog?.kind === 'delete' ? 'Why is it deleted? (recorded in the audit log; the files are removed)' : 'What did you fix? (the approver sees this)'}
            minLength={5}
            maxLength={500}
            autosize
            minRows={3}
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
          />
          <Text size="xs" c="dimmed">{dialog?.kind === 'resubmit' ? 'The report stays as it is. If it needs different content, request a new report where it was made.' : ''}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDialog(null)}>Cancel</Button>
            <Button color={dialog?.kind === 'reject' || dialog?.kind === 'delete' ? 'red' : undefined} loading={busy} disabled={text.trim().length < 5} onClick={submitDialog}>
              {dialog?.kind === 'reject' ? 'Reject' : dialog?.kind === 'delete' ? 'Delete' : 'Send again'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}

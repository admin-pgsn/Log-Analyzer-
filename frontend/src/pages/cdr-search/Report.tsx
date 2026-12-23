import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Send } from 'lucide-react'
import { api, errorMessage, type ReportHistoryRow } from '../../api/cdr-search/client'
import { fmtDateTime, tzLabel } from '../../lib/cdr-search/format'
import { Card, Field, PageHeader } from '../../components/cdr-search/Common'
import { NeedCase } from '../../components/cdr-search/DataState'
import { NumberInput, useActiveNumbers } from '../../components/cdr-search/NumberPicker'
import { lastYear } from './Anomalies'
import { useCase } from '../../state/cdr-search/CaseContext'

/** Save a Blob under a file name (browser download). Kept separate so tests can replace it. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

interface ReportForm {
  number: string
  format: string
  start_date: string
  end_date: string
}

interface ReportDone {
  filename: string
  sha256: string | null
  size: number
  status: 'pending' | 'approved'
}

const MIN_WHY = 10

/** `datetime-local` value (YYYY-MM-DDTHH:MM) -> ISO 8601 with the browser's UTC offset; `endOfMinute` adds :59 so the chosen minute is included. */
export function withOffset(local: string, endOfMinute = false): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.slice(0, 16))
  if (!m) return null
  const [, y, mo, d, h, mi] = m
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))
  if (Number.isNaN(date.getTime())) return null
  const offset = -date.getTimezoneOffset()
  const abs = Math.abs(offset)
  const zone = `${offset >= 0 ? '+' : '-'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
  return `${y}-${mo}-${d}T${h}:${mi}:${endOfMinute ? '59' : '00'}${zone}`
}

/** The status in words, as in the IPDR Exports list. */
export function approvalText(r: { approval_status?: string | null; decided_by?: string | null; decision_reason?: string | null }): string {
  if (r.approval_status === 'pending') return 'Waiting for approval'
  if (r.approval_status === 'rejected') return `Rejected${r.decision_reason ? `: ${r.decision_reason}` : ''}${r.decided_by ? ` (by ${r.decided_by})` : ''}`
  return r.decided_by ? `Approved by ${r.decided_by}` : 'Approved'
}

/** Exports for <case>: every analysis report of the case, newest first (download them from Report approvals). */
function ExportsHistory({ caseId, rows }: { caseId: string; rows: ReportHistoryRow[] | null }) {
  return (
    <Card className="exports-card" title={`Exports for ${caseId}`}>
      {rows === null ? <p className="muted small">Loading…</p> : rows.length === 0 ? <p className="muted small">No analysis report has been created for this case.</p> : (
        <div className="table-scroll"><table className="table exports-table" data-section="report-history">
          <thead><tr><th>Created ({tzLabel()})</th><th>By</th><th>Format</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.file_name ?? ''}-${i}`}>
                <td>{fmtDateTime(r.created_at)}</td>
                <td>{r.created_by ?? '—'}</td>
                <td>{(r.format ?? '').toUpperCase() || '—'}</td>
                <td>{approvalText(r)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </Card>
  )
}

export default function Report() {
  const { caseId } = useCase()
  // From / To with dates and times (the last 12 months until changed: from 00:00 a year ago to 23:59 today).
  const [form, setForm] = useState<ReportForm>(() => { const y = lastYear(); return { number: '', format: 'pdf', start_date: `${y.start_date}T00:00`, end_date: `${y.end_date}T23:59` } })
  const active = useActiveNumbers(caseId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<ReportDone | null>(null)
  const [why, setWhy] = useState('')
  const [history, setHistory] = useState<ReportHistoryRow[] | null>(null)
  const loadHistory = useCallback(() => {
    if (!caseId) return
    api.reportHistory(caseId).then((rows) => setHistory(Array.isArray(rows) ? rows : []), () => setHistory([]))
  }, [caseId])
  useEffect(loadHistory, [loadHistory])
  const set = (k: keyof ReportForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value })

  if (!caseId) return <><PageHeader title="Exports" /><NeedCase /></>

  const generate = async (e: FormEvent) => {
    e.preventDefault()
    const startTime = withOffset(form.start_date)
    const endTime = withOffset(form.end_date, true)
    if (!startTime || !endTime) { setError('Enter the From and To date and time.'); return }
    if (new Date(startTime).getTime() >= new Date(endTime).getTime()) { setError('The To date and time must be after From.'); return }
    if (why.trim().length < MIN_WHY) { setError(`Say why the report is needed (at least ${MIN_WHY} characters): the approver sees it.`); return }
    setBusy(true); setError(null); setDone(null)
    try {
      // Report approvals: the report is made now and waits for approval; it is downloaded from Report approvals.
      const made = await api.report({ case_id: caseId, number: form.number.trim(), format: form.format,
        start_time: startTime, end_time: endTime }, why.trim())
      setDone({ filename: made.file_name, sha256: made.sha256, size: made.size_bytes, status: made.approval_status })
      setWhy('')
      loadHistory()
    } catch (err) {
      setError(errorMessage(err) || 'The report could not be created.')
    } finally { setBusy(false) }
  }

  return (
    <div className="stack">
      
      <Card title="Create a report">
        <form className="filters report-create" onSubmit={generate}>
          <Field label="Number" hint="Empty = whole case"><NumberInput value={form.number} onChange={set('number')} suggestions={active} aria-label="Number" /></Field>
          <Field label="Format">
            <select value={form.format} onChange={set('format')} aria-label="Format">
              <option value="pdf">PDF – to read or print</option><option value="xlsx">Excel – to analyse</option>
            </select>
          </Field>
          <Field label={`From (${tzLabel()})`}><input type="datetime-local" required value={form.start_date} onChange={set('start_date')} /></Field>
          <Field label={`To (${tzLabel()})`}><input type="datetime-local" required value={form.end_date} onChange={set('end_date')} /></Field>
          <div className="report-why"><Field label="Why is this report needed?" hint={`The approver sees this · at least ${MIN_WHY} characters`}><textarea rows={3} maxLength={2000} placeholder="For example: court request of 20 Dec 2026 for the calls of the suspect's number" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why is this report needed?" /></Field></div>
          <div className="row report-create-actions"><button className="btn btn-primary" type="submit" disabled={busy}><Send size={14} aria-hidden="true" /> {busy ? 'Creating…' : 'Create'}</button></div>
        </form>
      </Card>
      {error && <p className="error-inline" role="alert">{error}</p>}
      {done && (
        <Card title="Report created">
          <dl className="kv" data-section="report-done">
            <div><dt>Status</dt><dd>{done.status === 'approved' ? 'Approved: download it from Report approvals' : 'Waiting for approval: once approved, download it from Report approvals'}</dd></div>
            <div><dt>File</dt><dd>{done.filename} ({done.size} bytes)</dd></div>
            <div><dt>SHA-256</dt><dd className="mono small">{done.sha256 || 'not provided'}</dd></div>
          </dl>
          <p className="muted small">The same SHA-256 is recorded in the audit trail of the case (action report.export), so a copy of this file can be verified later.</p>
        </Card>
      )}
      <ExportsHistory caseId={caseId} rows={history} />
      <p className="muted small" data-section="report-contents">The report covers frequency and duration, contacts, links with persons of interest, devices, anomaly indicators, analyst labels and the audit trail.</p>
    </div>
  )
}

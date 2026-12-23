import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders, type MockedApi } from './utils'

vi.mock('../../api/cdr-search/client', async (orig) => {
  const actual = await orig<typeof import('../../api/cdr-search/client')>()
  return { ...actual, api: { report: vi.fn(), reportHistory: vi.fn(), cases: vi.fn(), topContacts: vi.fn() } }
})

const { api: apiModule } = await import('../../api/cdr-search/client')
const api = apiModule as unknown as MockedApi
const { default: Report } = await import('../../pages/cdr-search/Report')

beforeEach(() => {
  vi.clearAllMocks()
  api.cases.mockResolvedValue({ items: [{ case_id: 'C1', record_count: 10 }] })
  api.reportHistory.mockResolvedValue([])
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
  globalThis.URL.revokeObjectURL = vi.fn()
})

describe('Analysis report page', () => {
  it('asks for the report in the chosen format and shows the file hash', async () => {
    api.report.mockResolvedValue({ approval_id: 'a1', approval_status: 'pending', file_name: 'C1-CDR-REPORT-0001-v1.xlsx', sha256: 'ab'.repeat(32), size_bytes: 10 })
    renderWithProviders(<Report />)
    await userEvent.type(await screen.findByLabelText('Number'), '919810000001')
    await userEvent.type(screen.getByLabelText('Why is this report needed?'), 'For the weekly case review')
    await userEvent.selectOptions(screen.getByLabelText('Format'), 'xlsx')
    await userEvent.click(screen.getByRole('button', { name: /^Create$/ }))
    await waitFor(() => expect(api.report).toHaveBeenCalledWith(expect.objectContaining({ case_id: 'C1', number: '919810000001', format: 'xlsx' }), 'For the weekly case review'))
    expect(await screen.findByText('Report created')).toBeInTheDocument()
    expect(screen.getByText(/Waiting for approval/)).toBeInTheDocument()
    expect(screen.getByText('ab'.repeat(32))).toBeInTheDocument()
    expect(screen.getByText(/recorded in the audit trail of the case/)).toBeInTheDocument()
  })

  it('shows the server message when the report is refused', async () => {
    api.report.mockRejectedValue({ response: { status: 422, data: { detail: 'The number has no canonical in-msisdn.v1 number.' } } })
    renderWithProviders(<Report />)
    await userEvent.type(await screen.findByLabelText('Number'), '123')
    await userEvent.type(screen.getByLabelText('Why is this report needed?'), 'For the weekly case review')
    await userEvent.click(screen.getByRole('button', { name: /^Create$/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no canonical')
    expect(screen.queryByText('Report created')).not.toBeInTheDocument()
  })

  it('starts on the last 12 months, offers the format in words and suggests the busiest numbers', async () => {
    api.topContacts.mockResolvedValue({ contacts: [{ contact_number: '919810000001', total_count: 12 }] })
    const { container } = renderWithProviders(<Report />)
    const input = await screen.findByLabelText('Number')
    expect((screen.getByLabelText(/From/) as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(screen.getByRole('option', { name: 'PDF – to read or print' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Excel – to analyse' })).toBeInTheDocument()
    await waitFor(() => expect(input.getAttribute('list')).toBeTruthy())
    expect((document.getElementById(input.getAttribute('list') as string) as HTMLElement).querySelector('option')?.getAttribute('label')).toBe('919810000001 · 12 records')
    expect(container.textContent).not.toMatch(/Download the communication analysis of the case \(or of one number\)/) // one-line description
    api.report.mockResolvedValue({ approval_id: 'a2', approval_status: 'approved', file_name: 'r.pdf', sha256: 'cd'.repeat(32), size_bytes: 1 })
    await userEvent.type(screen.getByLabelText('Why is this report needed?'), 'For the weekly case review')
    await userEvent.click(screen.getByRole('button', { name: /^Create$/ }))
    await waitFor(() => expect(api.report.mock.calls[0][0].start_time).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00[+-]\d{2}:\d{2}$/))
  })

  it('asks why the report is needed before sending it', async () => {
    renderWithProviders(<Report />)
    await userEvent.click(await screen.findByRole('button', { name: /^Create$/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Say why the report is needed')
    expect(api.report).not.toHaveBeenCalled()
  })

  it('lists the exports of the case with their approval, as the IPDR Exports list', async () => {
    api.reportHistory.mockResolvedValue([
      { created_at: '2026-12-22T09:01:50Z', created_by: 'krishna', format: 'pdf', file_name: 'a.pdf', approval_status: 'approved', decided_by: 'sushanth', decision_reason: null },
      { created_at: '2026-12-18T06:20:00Z', created_by: 'krishna', format: 'xlsx', file_name: 'b.xlsx', approval_status: 'rejected', decided_by: 'admin', decision_reason: 'Wrong period' },
      { created_at: '2026-12-17T06:20:00Z', created_by: 'hari', format: 'pdf', file_name: 'c.pdf', approval_status: 'pending', decided_by: null, decision_reason: null },
    ])
    renderWithProviders(<Report />)
    expect(await screen.findByText('Exports for C1')).toBeInTheDocument()
    expect(await screen.findByText('Approved by sushanth')).toBeInTheDocument()
    expect(screen.getByText('Rejected: Wrong period (by admin)')).toBeInTheDocument()
    expect(screen.getByText('Waiting for approval')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'By' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Report' })).not.toBeInTheDocument()
  })

  it('shows no NOT CERTIFIED line after the Exports list', async () => {
    renderWithProviders(<Report />)
    expect(await screen.findByText(/Exports for/)).toBeInTheDocument()
    expect(screen.queryByText(/not an official or certified forensic report/)).toBeNull()
  })
})

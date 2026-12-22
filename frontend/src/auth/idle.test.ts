import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_LIMIT_MS, holdActivity, markActivity, msUntilSignOut, resetActivity, setSystemActive, trackUploads } from './idle'

describe('inactivity rule (6 minutes)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('gives the full 6 minutes right after an action and counts down with no action', () => {
    resetActivity()
    expect(msUntilSignOut()).toBe(IDLE_LIMIT_MS)
    vi.advanceTimersByTime(5 * 60_000)
    expect(msUntilSignOut()).toBe(60_000) // the last minute: the countdown shows
    vi.advanceTimersByTime(60_000)
    expect(msUntilSignOut()).toBe(0)
  })

  it('restarts the 6 minutes on any action, also one recorded by another tab (shared localStorage)', () => {
    resetActivity()
    vi.advanceTimersByTime(5 * 60_000 + 30_000)
    localStorage.setItem('case-search.last-activity', String(Date.now())) // what another tab writes
    expect(msUntilSignOut()).toBe(IDLE_LIMIT_MS)
  })

  it('writes the clock at most once a second', () => {
    resetActivity()
    const first = localStorage.getItem('case-search.last-activity')
    vi.advanceTimersByTime(400)
    markActivity()
    expect(localStorage.getItem('case-search.last-activity')).toBe(first)
    vi.advanceTimersByTime(700)
    markActivity()
    expect(localStorage.getItem('case-search.last-activity')).not.toBe(first)
  })

  it('counts a running upload as activity until it ends', () => {
    resetActivity()
    const release = holdActivity()
    vi.advanceTimersByTime(20 * 60_000) // a very long upload
    expect(msUntilSignOut()).toBeGreaterThan(IDLE_LIMIT_MS - 10_000)
    release()
    expect(msUntilSignOut()).toBe(IDLE_LIMIT_MS)
    vi.advanceTimersByTime(IDLE_LIMIT_MS)
    expect(msUntilSignOut()).toBe(0)
  })

  it('treats a fetch that sends a file as activity while it runs', async () => {
    resetActivity()
    let finish: (r: Response) => void = () => {}
    const fake = { fetch: vi.fn(() => new Promise<Response>((r) => (finish = r))), XMLHttpRequest: undefined, FormData, Blob } as unknown as Window & typeof globalThis
    trackUploads(fake)
    const pending = fake.fetch('/x', { method: 'POST', body: new FormData() })
    vi.advanceTimersByTime(10 * 60_000)
    expect(msUntilSignOut()).toBeGreaterThan(IDLE_LIMIT_MS - 10_000)
    finish(new Response('ok'))
    await pending
    vi.advanceTimersByTime(IDLE_LIMIT_MS)
    expect(msUntilSignOut()).toBe(0)
  })
})

describe('computer-wide idle detection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    localStorage.clear()
  })
  afterEach(() => {
    setSystemActive(true)
    vi.useRealTimers()
  })

  it('does not sign out while the person uses the computer elsewhere, then counts 6 minutes from their last input', () => {
    resetActivity()
    setSystemActive(true) // working in another tab
    vi.advanceTimersByTime(20 * 60_000)
    expect(msUntilSignOut()).toBe(IDLE_LIMIT_MS)
    setSystemActive(false) // the computer reports 1 minute without any input
    expect(msUntilSignOut()).toBe(IDLE_LIMIT_MS - 60_000)
    vi.advanceTimersByTime(5 * 60_000)
    expect(msUntilSignOut()).toBe(0)
  })
})

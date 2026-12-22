// One inactivity rule for the whole application: after 6 minutes with no action the person is signed out.
//
// - "Action" = mouse move/click, key press, scroll or touch in this tab, in any other tab of this browser, or inside the
//   embedded CDR and IPDR screens. A running upload also counts, for as long as it runs.
// - The last action time is kept in localStorage, so every tab reads the same clock.
// - The last minute is shown as a countdown (see IdleTimer in components/AppLayout.tsx); at 0:00 the person is signed out.

export const IDLE_LIMIT_MS = 6 * 60_000
export const WARNING_MS = 60_000 // the countdown is shown for the last minute

const ACTIVITY_KEY = 'case-search.last-activity'
const LOGOUT_KEY = 'case-search.idle-logout'
const WRITE_EVERY_MS = 1000 // mouse moves come in hundreds a second: the clock is written at most once a second
const EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'scroll', 'touchstart', 'touchmove', 'pointerdown', 'click'] as const

let lastWrite = 0
let memoryActivity = Date.now()
let holds = 0
let holdTimer: number | null = null
const listeners = new Set<() => void>()

function read(key: string): number {
  try {
    const value = Number(localStorage.getItem(key))
    return Number.isFinite(value) ? value : 0
  } catch {
    return 0
  }
}

/** Records "the person just did something" (all tabs see it). `force` skips the once-a-second limit. */
export function markActivity(force = false) {
  const now = Date.now()
  if (!force && now - lastWrite < WRITE_EVERY_MS) return
  lastWrite = now
  try {
    localStorage.setItem(ACTIVITY_KEY, String(now))
  } catch {
    /* storage blocked: this tab then keeps its own clock below */
  }
  memoryActivity = now
  listeners.forEach((fn) => fn())
}

/** When the last action happened (ms since 1970), in any tab. While the computer's own idle detection says the person is
 *  using the computer (any browser tab, any program), they count as active right now. */
export function lastActivityAt(): number {
  if (systemWatching && systemActive) return Date.now()
  return Math.max(read(ACTIVITY_KEY), memoryActivity)
}

// --- Idle detection by the browser (Chrome/Edge "Idle Detection API") --------------------------------------------------
// A web page can't see what happens in other tabs (other websites), but the browser can tell whether the person has used
// the computer's keyboard or mouse at all. While they have (for example working in another tab), no sign-out happens here.
// Only when the whole computer has been untouched for the idle time is the person signed out of THIS application; other
// sites and tabs are never touched. It needs the person to allow "Know when you're actively using your device" once;
// without that (or in a browser that lacks it) only actions inside this application count.
const SYSTEM_THRESHOLD_MS = 60_000 // the smallest the browser allows
let systemWatching = false
let systemActive = false

/** The computer reported that the person is using it (true) or has been away for SYSTEM_THRESHOLD_MS (false). */
export function setSystemActive(active: boolean) {
  if (!systemWatching) systemWatching = true
  if (active === systemActive) return
  systemActive = active
  if (!active) {
    // The last real input was one threshold ago: the 6 minutes count from then.
    const at = Date.now() - SYSTEM_THRESHOLD_MS
    memoryActivity = Math.max(memoryActivity, at)
    try {
      if (at > read(ACTIVITY_KEY)) localStorage.setItem(ACTIVITY_KEY, String(at))
    } catch {
      /* storage blocked */
    }
  }
  listeners.forEach((fn) => fn())
}

interface IdleDetectorLike extends EventTarget {
  userState: 'active' | 'idle' | null
  start(options: { threshold: number; signal?: AbortSignal }): Promise<void>
}

/** Starts the computer-wide idle watch when the browser offers it. Returns the way to stop. */
export function watchSystemIdle(): () => void {
  const w = window as unknown as { IdleDetector?: { new (): IdleDetectorLike; requestPermission(): Promise<'granted' | 'denied'> } }
  const Detector = w.IdleDetector
  if (!Detector) return () => {}
  const abort = new AbortController()
  let started = false
  const begin = async () => {
    if (started || abort.signal.aborted) return
    started = true
    try {
      const detector = new Detector()
      detector.addEventListener('change', () => setSystemActive(detector.userState === 'active'))
      await detector.start({ threshold: SYSTEM_THRESHOLD_MS, signal: abort.signal })
      setSystemActive(detector.userState === 'active')
    } catch {
      started = false
      systemWatching = false // refused or unavailable: only actions inside this application count
    }
  }
  const askOnFirstClick = () => {
    window.removeEventListener('click', askOnFirstClick, true)
    Detector.requestPermission()
      .then((answer) => (answer === 'granted' ? begin() : undefined))
      .catch(() => {})
  }
  const permissions = (navigator as Navigator & { permissions?: Permissions }).permissions
  const query = permissions?.query({ name: 'idle-detection' as PermissionName }) ?? Promise.resolve({ state: 'prompt' } as PermissionStatus)
  query
    .then((status) => {
      if (abort.signal.aborted) return
      if (status.state === 'granted') void begin()
      else if (status.state === 'prompt') window.addEventListener('click', askOnFirstClick, true) // a click is needed to ask
    })
    .catch(() => window.addEventListener('click', askOnFirstClick, true))
  return () => {
    abort.abort()
    window.removeEventListener('click', askOnFirstClick, true)
    systemWatching = false
    systemActive = false
  }
}

/** Milliseconds of inactivity still allowed (6:00 right after an action, 0 when the time is up). */
export function msUntilSignOut(now = Date.now()): number {
  return Math.max(0, IDLE_LIMIT_MS - (now - lastActivityAt()))
}

/** Keeps the clock at "just active" while something long runs (an upload). Call the returned function when it ends. */
export function holdActivity(): () => void {
  holds += 1
  if (holdTimer === null) holdTimer = window.setInterval(() => markActivity(true), 5000)
  markActivity(true)
  let released = false
  return () => {
    if (released) return
    released = true
    holds = Math.max(0, holds - 1)
    markActivity(true) // the upload ending counts as the last action
    if (holds === 0 && holdTimer !== null) {
      window.clearInterval(holdTimer)
      holdTimer = null
    }
  }
}

/** Starts the idle clock for a new login: the 6 minutes begin now. */
export function resetActivity() {
  markActivity(true)
}

/** Tells every tab of this browser that the idle limit was reached, so they all sign out. */
export function broadcastIdleLogout() {
  try {
    localStorage.setItem(LOGOUT_KEY, String(Date.now()))
  } catch {
    /* nothing to share */
  }
}

/** Calls `fn` when another tab signed out because of inactivity. Returns the way to stop listening. */
export function onIdleLogoutElsewhere(fn: () => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === LOGOUT_KEY && e.newValue) fn()
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}

/** Calls `fn` whenever an action is recorded here or in another tab. Returns the way to stop listening. */
export function onActivity(fn: () => void): () => void {
  listeners.add(fn)
  const handler = (e: StorageEvent) => {
    if (e.key === ACTIVITY_KEY) fn()
  }
  window.addEventListener('storage', handler)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', handler)
  }
}

function isUploadBody(body: unknown): boolean {
  return typeof Blob !== 'undefined' && (body instanceof Blob || (typeof FormData !== 'undefined' && body instanceof FormData) || body instanceof ArrayBuffer)
}

const patched = new WeakSet<object>()

/** Makes requests that send a file (FormData, Blob, ArrayBuffer) count as activity until they finish. Safe to call twice. */
export function trackUploads(win: Window & typeof globalThis) {
  if (patched.has(win)) return
  patched.add(win)
  const nativeFetch = win.fetch?.bind(win)
  if (nativeFetch) {
    win.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (!isUploadBody(init?.body) && !(win.FormData && init?.body instanceof win.FormData) && !(win.Blob && init?.body instanceof win.Blob)) {
        return nativeFetch(input, init)
      }
      const release = holdActivity()
      return nativeFetch(input, init).finally(release)
    }
  }
  const proto = win.XMLHttpRequest?.prototype
  if (proto) {
    const nativeSend = proto.send
    proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
      if (isUploadBody(body) || (win.FormData && body instanceof win.FormData) || (win.Blob && body instanceof win.Blob)) {
        const release = holdActivity()
        this.addEventListener('loadend', release, { once: true })
      }
      return nativeSend.call(this, body as XMLHttpRequestBodyInit | null)
    }
  }
}

/** Watches actions in one window (the page itself, or an embedded screen). Returns the way to stop. */
export function trackWindow(win: Window & typeof globalThis): () => void {
  const onEvent = () => markActivity()
  for (const name of EVENTS) win.addEventListener(name, onEvent, { passive: true, capture: true })
  trackUploads(win)
  return () => {
    try {
      for (const name of EVENTS) win.removeEventListener(name, onEvent, { capture: true } as EventListenerOptions)
    } catch {
      /* the embedded screen is already gone */
    }
  }
}

/** Watches an embedded screen (iframe) of the same site, now and after each reload of it. Cross-site frames can't be seen. */
export function trackFrame(frame: HTMLIFrameElement): () => void {
  let stop: (() => void) | null = null
  const attach = () => {
    stop?.()
    stop = null
    try {
      const win = frame.contentWindow as (Window & typeof globalThis) | null
      if (win && win.document) stop = trackWindow(win)
    } catch {
      /* a frame from another site: its own activity can't be read */
    }
  }
  frame.addEventListener('load', attach)
  attach()
  return () => {
    frame.removeEventListener('load', attach)
    stop?.()
  }
}

/** Finds embedded screens as they appear and watches each. Returns the way to stop. */
export function trackFrames(root: Document = document): () => void {
  const watched = new Map<HTMLIFrameElement, () => void>()
  const scan = () => {
    root.querySelectorAll('iframe').forEach((frame) => {
      if (!watched.has(frame)) watched.set(frame, trackFrame(frame))
    })
    for (const [frame, stop] of watched) {
      if (!frame.isConnected) {
        stop()
        watched.delete(frame)
      }
    }
  }
  scan()
  const observer = new MutationObserver(scan)
  observer.observe(root.documentElement, { childList: true, subtree: true })
  return () => {
    observer.disconnect()
    watched.forEach((stop) => stop())
    watched.clear()
  }
}

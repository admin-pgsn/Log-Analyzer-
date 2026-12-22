import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setUnauthorizedHandler, tokenStore } from '../api/client'
import { getMe, login as loginRequest, refreshToken, loginSecondStep as secondStepRequest } from '../api/endpoints'
import type { UserOut } from '../api/types'
import { AuthContext, type AuthValue } from './context'
import { msUntilSignOut, resetActivity, trackFrames, trackWindow, watchSystemIdle } from './idle'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<UserOut | null>(null)
  const [loading, setLoading] = useState(() => tokenStore.get() !== null)

  const forget = useCallback(() => {
    tokenStore.clear()
    setUser(null)
    queryClient.clear() // no case data stays in memory after logout
  }, [queryClient])

  useEffect(() => setUnauthorizedHandler(forget), [forget])

  useEffect(() => {
    if (!tokenStore.get()) return
    if (msUntilSignOut() <= 0) {
      tokenStore.clear() // the 6 idle minutes ran out while the tab was closed or asleep
      setLoading(false)
      return
    }
    getMe()
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false))
  }, [])

  // While someone is signed in: watch their actions (this page, the embedded CDR/IPDR screens, uploads) and keep the
  // short-lived login token renewed. The person is signed out by the idle rule (IdleTimer), never by the token's age.
  useEffect(() => {
    if (user === null) return
    const stopWindow = trackWindow(window)
    const stopFrames = trackFrames()
    const stopSystem = watchSystemIdle()
    const renew = () => {
      if (msUntilSignOut() <= 0 || !tokenStore.get()) return
      refreshToken()
        .then((t) => {
          if (tokenStore.get()) tokenStore.set(t.access_token)
        })
        .catch(() => {}) // a 401 here signs out through the usual handler
    }
    const id = window.setInterval(renew, 5 * 60_000)
    return () => {
      window.clearInterval(id)
      stopWindow()
      stopFrames()
      stopSystem()
    }
  }, [user === null])

  const login = useCallback(async (username: string, password: string) => {
    const token = await loginRequest(username, password)
    if (token.mfa_required && token.mfa_ticket) return { mfaTicket: token.mfa_ticket }
    resetActivity()
    tokenStore.set(token.access_token)
    setUser(await getMe())
    return null
  }, [])

  const loginSecondStep = useCallback(async (ticket: string, code: string) => {
    const token = await secondStepRequest(ticket, code)
    resetActivity()
    tokenStore.set(token.access_token)
    setUser(await getMe())
  }, [])

  const reload = useCallback(async () => setUser(await getMe()), [])

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      login,
      loginSecondStep,
      logout: forget,
      reload,
      hasRole: (...roles) => user !== null && roles.includes(user.role),
    }),
    [user, loading, login, loginSecondStep, forget, reload],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}

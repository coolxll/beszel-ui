import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { HAS_SERVICE_ACCOUNT, NO_AUTH, pb, SERVICE_ACCOUNT } from '../lib/pb'

const MANUAL_AUTH_KEY = 'beszel-ui:manual-auth'

interface AuthState {
  isAuthed: boolean
  isReady: boolean
  email: string | null
  /** True when the active session is the build-time readonly service account. */
  isServiceAccount: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false)
  const [isAuthed, setIsAuthed] = useState(pb.authStore.isValid)
  const [email, setEmail] = useState<string | null>(
    (pb.authStore.record?.email as string | undefined) ?? null,
  )

  useEffect(() => {
    const init = async () => {
      if (NO_AUTH) {
        setIsAuthed(false)
        setEmail(null)
        setIsReady(true)
        return
      }

      // If the user explicitly logged in with a personal/admin account, preserve
      // that session instead of immediately overwriting it with the service account.
      const hasManualOverride =
        typeof window !== 'undefined' &&
        window.sessionStorage.getItem(MANUAL_AUTH_KEY) === '1' &&
        pb.authStore.isValid

      if (hasManualOverride) {
        try {
          await pb.collection('users').authRefresh()
          setIsAuthed(pb.authStore.isValid)
          setEmail((pb.authStore.record?.email as string | undefined) ?? null)
          setIsReady(true)
          return
        } catch {
          pb.authStore.clear()
          window.sessionStorage.removeItem(MANUAL_AUTH_KEY)
        }
      }

      if (HAS_SERVICE_ACCOUNT && SERVICE_ACCOUNT.email && SERVICE_ACCOUNT.password) {
        try {
          pb.authStore.clear()
          await pb
            .collection('users')
            .authWithPassword(SERVICE_ACCOUNT.email, SERVICE_ACCOUNT.password)
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error('[beszel-ui] service-account login failed:', err)
          pb.authStore.clear()
        }
        setIsAuthed(pb.authStore.isValid)
        setEmail((pb.authStore.record?.email as string | undefined) ?? null)
        setIsReady(true)
        return
      }

      if (pb.authStore.isValid) {
        try {
          await pb.collection('users').authRefresh()
        } catch {
          pb.authStore.clear()
        }
      }
      setIsAuthed(pb.authStore.isValid)
      setEmail((pb.authStore.record?.email as string | undefined) ?? null)
      setIsReady(true)
    }
    void init()

    const unsub = pb.authStore.onChange(() => {
      setIsAuthed(pb.authStore.isValid)
      setEmail((pb.authStore.record?.email as string | undefined) ?? null)
    })
    return () => {
      unsub()
    }
  }, [])

  const login = useCallback(async (mail: string, password: string) => {
    await pb.collection('users').authWithPassword(mail, password)
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(MANUAL_AUTH_KEY, '1')
    }
  }, [])

  const logout = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(MANUAL_AUTH_KEY)
    }
    pb.authStore.clear()
  }, [])

  const isActiveServiceAccount = Boolean(
    HAS_SERVICE_ACCOUNT &&
      SERVICE_ACCOUNT.email &&
      (!email || email.toLowerCase() === SERVICE_ACCOUNT.email.toLowerCase()),
  )

  const value = useMemo(
    () => ({
      isAuthed,
      isReady,
      email,
      isServiceAccount: isActiveServiceAccount,
      login,
      logout,
    }),
    [isAuthed, isReady, email, isActiveServiceAccount, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { getAccessToken, googleSignIn, initAuth, logout } from '../firebase'
import { clearDriveCaches } from '../trips/photos/googleDrive'

export type AuthState = {
  authReady: boolean
  user: User | null
  hasDriveToken: boolean
  isSigningIn: boolean
  authError: string | null
  signIn: () => Promise<boolean>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [hasDriveToken, setHasDriveToken] = useState(false)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    return initAuth(
      (signedInUser, token) => {
        setUser(signedInUser)
        setHasDriveToken(Boolean(token))
        setAuthReady(true)
      },
      () => {
        clearDriveCaches()
        setUser(null)
        setHasDriveToken(false)
        setAuthReady(true)
      },
    )
  }, [])

  const signIn = useCallback(async () => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const result = await googleSignIn()
      setUser(result.user)
      setHasDriveToken(Boolean(result.accessToken))
      setAuthReady(true)
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sign-in failed'
      setAuthError(message)
      setHasDriveToken(Boolean(getAccessToken()))
      return false
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    setAuthError(null)
    clearDriveCaches()
    await logout()
    setUser(null)
    setHasDriveToken(false)
  }, [])

  return (
    <AuthContext.Provider value={{
      authReady,
      user,
      hasDriveToken,
      isSigningIn,
      authError,
      signIn,
      signOut,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = use(AuthContext)
  if (!ctx) {
    return {
      authReady: true,
      user: null,
      hasDriveToken: false,
      isSigningIn: false,
      authError: null,
      signIn: async () => false,
      signOut: async () => {},
    }
  }
  return ctx
}

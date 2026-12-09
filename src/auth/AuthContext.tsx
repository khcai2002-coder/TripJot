import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import {
  connectGoogleDrive,
  emailSignIn,
  emailSignUp,
  getAccessToken,
  googleSignIn,
  guestSignIn,
  initAuth,
  logout,
} from '../firebase'
import type { MessageKey } from '../i18n/zh'
import { clearDriveCaches } from '../trips/photos/googleDrive'
import { mapFirebaseAuthError } from './authHelpers'

export type AuthState = {
  authReady: boolean
  user: User | null
  hasDriveToken: boolean
  isSigningIn: boolean
  authError: MessageKey | null
  signIn: () => Promise<boolean>
  signInAsGuest: () => Promise<boolean>
  signInWithEmail: (email: string, password: string) => Promise<boolean>
  signUpWithEmail: (email: string, password: string) => Promise<boolean>
  connectDrive: () => Promise<boolean>
  clearAuthError: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [hasDriveToken, setHasDriveToken] = useState(false)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [authError, setAuthError] = useState<MessageKey | null>(null)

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

  const clearAuthError = useCallback(() => {
    setAuthError(null)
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
      setAuthError(mapFirebaseAuthError(error))
      setHasDriveToken(Boolean(getAccessToken()))
      return false
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signInAsGuest = useCallback(async () => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const result = await guestSignIn()
      setUser(result.user)
      setHasDriveToken(false)
      setAuthReady(true)
      return true
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
      return false
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const result = await emailSignIn(email, password)
      setUser(result.user)
      setHasDriveToken(false)
      setAuthReady(true)
      return true
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
      return false
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const result = await emailSignUp(email, password)
      setUser(result.user)
      setHasDriveToken(false)
      setAuthReady(true)
      return true
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
      return false
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const connectDrive = useCallback(async () => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const result = await connectGoogleDrive()
      setUser(result.user)
      setHasDriveToken(Boolean(result.accessToken))
      setAuthReady(true)
      return true
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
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
      signInAsGuest,
      signInWithEmail,
      signUpWithEmail,
      connectDrive,
      clearAuthError,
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
      signInAsGuest: async () => false,
      signInWithEmail: async () => false,
      signUpWithEmail: async () => false,
      connectDrive: async () => false,
      clearAuthError: () => {},
      signOut: async () => {},
    }
  }
  return ctx
}

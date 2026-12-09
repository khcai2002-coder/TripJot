import { initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  type User,
} from 'firebase/auth'
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore'
import firebaseConfig from '../firebase-applet-config.json'

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
] as const

const hasValidConfig = Boolean(
  firebaseConfig?.projectId &&
  firebaseConfig.projectId !== 'remixed-project-id' &&
  firebaseConfig.apiKey &&
  firebaseConfig.firestoreDatabaseId,
)

export const app = initializeApp(firebaseConfig)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId)
export const auth = getAuth(app)

const provider = new GoogleAuthProvider()
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope)
}

let isSigningIn = false
let cachedAccessToken: string | null = null

export function isFirebaseConfigured(): boolean {
  return hasValidConfig
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken)
    } else if (!isSigningIn) {
      cachedAccessToken = null
      if (onAuthFailure) onAuthFailure()
    }
  })
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true
  try {
    const result = await signInWithPopup(auth, provider)
    const credential = GoogleAuthProvider.credentialFromResult(result)
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Firebase Auth')
    }
    cachedAccessToken = credential.accessToken
    return { user: result.user, accessToken: cachedAccessToken }
  } finally {
    isSigningIn = false
  }
}

export async function guestSignIn(): Promise<{ user: User }> {
  isSigningIn = true
  try {
    const result = await signInAnonymously(auth)
    cachedAccessToken = null
    return { user: result.user }
  } finally {
    isSigningIn = false
  }
}

export async function emailSignIn(email: string, password: string): Promise<{ user: User }> {
  isSigningIn = true
  try {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password)
    cachedAccessToken = null
    return { user: result.user }
  } finally {
    isSigningIn = false
  }
}

export async function emailSignUp(email: string, password: string): Promise<{ user: User }> {
  isSigningIn = true
  try {
    const result = await createUserWithEmailAndPassword(auth, email.trim(), password)
    cachedAccessToken = null
    return { user: result.user }
  } finally {
    isSigningIn = false
  }
}

/**
 * Connects or refreshes Google Drive access for the current user without losing their UID
 * or trip group memberships. Links Google for Guest / Email users; re-authenticates Google users.
 */
export async function connectGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  const currentUser = auth.currentUser
  if (!currentUser) {
    return googleSignIn()
  }
  isSigningIn = true
  try {
    const hasGoogleProvider = currentUser.providerData?.some(p => p.providerId === 'google.com')
    const result = hasGoogleProvider
      ? await reauthenticateWithPopup(currentUser, provider)
      : await linkWithPopup(currentUser, provider)
    const credential = GoogleAuthProvider.credentialFromResult(result)
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Firebase Auth')
    }
    cachedAccessToken = credential.accessToken
    return { user: result.user, accessToken: cachedAccessToken }
  } finally {
    isSigningIn = false
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken
}

export function clearAccessToken(): void {
  cachedAccessToken = null
}

export async function logout(): Promise<void> {
  cachedAccessToken = null
  await auth.signOut()
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string
  operationType: OperationType
  path: string | null
  authInfo: {
    userId?: string | null
    email?: string | null
    emailVerified?: boolean | null
    isAnonymous?: boolean | null
    tenantId?: string | null
    providerInfo?: {
      providerId?: string | null
      email?: string | null
    }[]
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(p => ({
        providerId: p.providerId,
        email: p.email,
      })) || [],
    },
    operationType,
    path,
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo))
  throw new Error(JSON.stringify(errInfo))
}

async function testConnection() {
  if (!hasValidConfig || typeof window === 'undefined' || import.meta.env.MODE === 'test') return
  try {
    await getDocFromServer(doc(db, 'test', 'connection'))
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.')
    }
  }
}

void testConnection()

import type { MessageKey } from '../i18n/zh'

export type AuthValidationError = 'authInvalidEmail' | 'authWeakPassword'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateEmailAuthInput(email: string, password: string): AuthValidationError | null {
  const normalizedEmail = email.trim()
  if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
    return 'authInvalidEmail'
  }
  if (password.length < 6) {
    return 'authWeakPassword'
  }
  return null
}

function extractAuthErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  if (error instanceof Error) {
    const match = error.message.match(/auth\/[a-z-]+/)
    if (match) return match[0]
  }
  return null
}

export function mapFirebaseAuthError(error: unknown): MessageKey {
  const code = extractAuthErrorCode(error)
  switch (code) {
    case 'auth/invalid-email':
      return 'authInvalidEmail'
    case 'auth/weak-password':
      return 'authWeakPassword'
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'authInvalidCredential'
    case 'auth/email-already-in-use':
      return 'authEmailInUse'
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'authMethodDisabled'
    case 'auth/credential-already-in-use':
    case 'auth/email-already-exists':
      return 'authGoogleAlreadyLinked'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'authPopupClosed'
    case 'auth/too-many-requests':
      return 'authTooManyRequests'
    default:
      return 'tripError'
  }
}

export function formatAccountLabel(
  user: { displayName?: string | null; email?: string | null; isAnonymous?: boolean | null },
  guestLabel: string,
  fallbackLabel: string,
): string {
  const displayName = user.displayName?.trim()
  if (displayName) return displayName.split(/\s+/)[0]
  const email = user.email?.trim()
  if (email) return email.split('@')[0] || email
  if (user.isAnonymous) return guestLabel
  return fallbackLabel
}

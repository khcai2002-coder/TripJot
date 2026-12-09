import { useId, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { validateEmailAuthInput } from '../auth/authHelpers'
import { useT } from '../i18n/Language'
import type { MessageKey } from '../i18n/zh'
import { GoogleSignInButton } from './GoogleSignInButton'

export function AuthPanel() {
  const { t } = useT()
  const {
    isSigningIn,
    authError,
    signIn,
    signInAsGuest,
    signInWithEmail,
    signUpWithEmail,
    clearAuthError,
  } = useAuth()
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState<MessageKey | null>(null)
  const emailId = useId()
  const passwordId = useId()

  const activeError = localError ?? authError

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    clearAuthError()
    const validationError = validateEmailAuthInput(email, password)
    if (validationError) {
      setLocalError(validationError)
      return
    }
    setLocalError(null)
    if (mode === 'signUp') {
      await signUpWithEmail(email, password)
    } else {
      await signInWithEmail(email, password)
    }
  }

  function handleToggleMode() {
    setMode(current => (current === 'signIn' ? 'signUp' : 'signIn'))
    setLocalError(null)
    clearAuthError()
  }

  function handleGuestClick() {
    setLocalError(null)
    clearAuthError()
    void signInAsGuest()
  }

  function handleGoogleClick() {
    setLocalError(null)
    clearAuthError()
    void signIn()
  }

  return (
    <div className="auth-gate">
      <p className="auth-prompt">{t('signInPrompt')}</p>

      <div className="auth-guest-block">
        <button
          className="pill auth-guest-btn"
          type="button"
          onClick={handleGuestClick}
          disabled={isSigningIn}
        >
          {isSigningIn ? t('loading') : t('continueAsGuest')}
        </button>
        <p className="auth-hint">{t('guestHint')}</p>
      </div>

      <div className="auth-divider" aria-hidden="true">
        <span>{t('orDivider')}</span>
      </div>

      <form
        className="auth-email-form"
        aria-label={mode === 'signUp' ? t('createAccount') : t('signInEmail')}
        onSubmit={event => void handleEmailSubmit(event)}
        noValidate
      >
        <label htmlFor={emailId}>
          {t('emailAddress')}
          <input
            id={emailId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={event => {
              setEmail(event.target.value)
              if (localError) setLocalError(null)
            }}
            disabled={isSigningIn}
            required
          />
        </label>
        <label htmlFor={passwordId}>
          {t('password')}
          <input
            id={passwordId}
            name="password"
            type="password"
            autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
            value={password}
            onChange={event => {
              setPassword(event.target.value)
              if (localError) setLocalError(null)
            }}
            disabled={isSigningIn}
            minLength={6}
            required
          />
        </label>
        <div className="auth-email-actions">
          <button className="pill auth-email-submit" type="submit" disabled={isSigningIn}>
            {isSigningIn ? t('loading') : t(mode === 'signUp' ? 'createAccount' : 'signInEmail')}
          </button>
          <button
            className="text-link auth-mode-switch"
            type="button"
            onClick={handleToggleMode}
            disabled={isSigningIn}
          >
            {t(mode === 'signUp' ? 'switchToSignIn' : 'switchToSignUp')}
          </button>
        </div>
      </form>

      <div className="auth-divider" aria-hidden="true">
        <span>{t('orDivider')}</span>
      </div>

      <div className="auth-google-block">
        <GoogleSignInButton
          label={isSigningIn ? t('loading') : t('signInGoogle')}
          onClick={handleGoogleClick}
          disabled={isSigningIn}
        />
        <p className="auth-hint">{t('googleDriveNote')}</p>
      </div>

      {activeError && (
        <p className="auth-error" role="alert">
          {t(activeError)}
        </p>
      )}
    </div>
  )
}

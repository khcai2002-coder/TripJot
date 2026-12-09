import test from 'node:test'
import assert from 'node:assert/strict'
import { formatAccountLabel, mapFirebaseAuthError, validateEmailAuthInput } from './src/auth/authHelpers'

test('validateEmailAuthInput accepts QQ, 163, iCloud, and standard email addresses with >=6 char passwords', () => {
  assert.equal(validateEmailAuthInput('12345678@qq.com', 'secret123'), null)
  assert.equal(validateEmailAuthInput('  traveler@163.com  ', '123456'), null)
  assert.equal(validateEmailAuthInput('alex@icloud.com', 'abcdef'), null)
})

test('validateEmailAuthInput rejects malformed emails and short passwords', () => {
  assert.equal(validateEmailAuthInput('', 'secret123'), 'authInvalidEmail')
  assert.equal(validateEmailAuthInput('not-an-email', 'secret123'), 'authInvalidEmail')
  assert.equal(validateEmailAuthInput('user@localhost', 'secret123'), 'authInvalidEmail')
  assert.equal(validateEmailAuthInput('user@qq.com', '12345'), 'authWeakPassword')
  assert.equal(validateEmailAuthInput('user@qq.com', ''), 'authWeakPassword')
})

test('mapFirebaseAuthError maps Firebase error codes and fallback errors cleanly', () => {
  assert.equal(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), 'authInvalidCredential')
  assert.equal(mapFirebaseAuthError({ code: 'auth/wrong-password' }), 'authInvalidCredential')
  assert.equal(mapFirebaseAuthError({ code: 'auth/user-not-found' }), 'authInvalidCredential')
  assert.equal(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), 'authEmailInUse')
  assert.equal(mapFirebaseAuthError({ code: 'auth/weak-password' }), 'authWeakPassword')
  assert.equal(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), 'authMethodDisabled')
  assert.equal(mapFirebaseAuthError({ code: 'auth/admin-restricted-operation' }), 'authMethodDisabled')
  assert.equal(mapFirebaseAuthError({ code: 'auth/credential-already-in-use' }), 'authGoogleAlreadyLinked')
  assert.equal(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }), 'authPopupClosed')
  assert.equal(mapFirebaseAuthError({ code: 'auth/too-many-requests' }), 'authTooManyRequests')
  assert.equal(mapFirebaseAuthError(new Error('Firebase: Error (auth/invalid-email).')), 'authInvalidEmail')
  assert.equal(mapFirebaseAuthError(new Error('Unknown network error')), 'tripError')
})

test('formatAccountLabel formats Google, Email, and Guest accounts cleanly', () => {
  assert.equal(formatAccountLabel({ displayName: 'Ming Chen', email: 'ming@gmail.com', isAnonymous: false }, '游客', '退出登录'), 'Ming')
  assert.equal(formatAccountLabel({ displayName: null, email: '123456@qq.com', isAnonymous: false }, '游客', '退出登录'), '123456')
  assert.equal(formatAccountLabel({ displayName: null, email: null, isAnonymous: true }, '游客', '退出登录'), '游客')
  assert.equal(formatAccountLabel({ displayName: '', email: '', isAnonymous: false }, 'Guest', 'Sign out'), 'Sign out')
})

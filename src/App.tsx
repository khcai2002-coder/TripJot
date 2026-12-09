import { HashRouter, Link, Route, Routes } from 'react-router'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { formatAccountLabel } from './auth/authHelpers'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LanguagePicker } from './components/LanguagePicker'
import { PageTitle } from './components/Shell'
import { LanguageProvider, useT } from './i18n/Language'
import { DemoPage } from './trips/Itinerary'
import { GroupPage, GroupsPage, JoinPage, TripHome } from './trips/Trips'

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LanguageProvider>
          <TripShell />
        </LanguageProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

function TripShell() {
  const { t } = useT()
  const { user, signOut } = useAuth()
  const subtitle = t('appSubtitle')

  return <HashRouter>
    <div className="app-shell">
      <header className="app-header">
        <Link className="brand" to="/">
          <span className="brand-icon" aria-hidden="true">
            <img className="brand-logo-img" src="/assets/aistudio/1796839616343_eb07b9b6.png" alt="" />
          </span>
          <span>
            <span lang="zh-CN">{t('appName')}</span>
            {subtitle && <small className="brand-subtitle">{subtitle}</small>}
          </span>
        </Link>
        <div className="header-actions">
          {user && (
            <button
              className="pill account-pill"
              type="button"
              onClick={() => void signOut()}
              title={user.email ?? user.displayName ?? (user.isAnonymous ? t('guestLabel') : undefined)}
            >
              <span>{formatAccountLabel(user, t('guestLabel'), t('signOut'))}</span>
              <span aria-hidden="true">·</span>
              <span>{t('signOut')}</span>
            </button>
          )}
          <LanguagePicker />
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<TripHome />} />
          <Route path="/join/:code" element={<JoinPage />} />
          <Route path="/groups" element={<GroupsPage />} />
          <Route path="/groups/:id" element={<GroupPage />} />
          <Route path="/groups/:id/past" element={<GroupPage archive />} />
          <Route path="/demo" element={<DemoPage key="current-demo" />} />
          <Route path="/demo/past/portugal" element={<DemoPage key="past-demo" past />} />
          <Route path="*" element={<><PageTitle>{t('notFound')}</PageTitle>
            <Link className="pill" to="/">{t('backHome')}</Link></>} />
        </Routes>
      </main>
    </div>
  </HashRouter>
}

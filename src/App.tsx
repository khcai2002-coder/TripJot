import { HashRouter, Link, Route, Routes } from 'react-router'
import { Icon } from './components/Icon'
import { PageTitle } from './components/Shell'
import { GroupPage, GroupsPage, JoinPage, TripHome } from './trips/Trips'
import { DemoPage } from './trips/Itinerary'
import { LanguageProvider, useT } from './i18n/Language'

export default function App() {
  return <LanguageProvider><TripShell /></LanguageProvider>
}

function TripShell() {
  const { language, toggleLanguage, t } = useT()
  const subtitle = t('appSubtitle')

  return <HashRouter>
    <div className="app-shell">
      <header className="app-header">
        <Link className="brand" to="/">
          <span className="brand-icon"><Icon name="compass" /></span>
          <span>
            <span lang="zh-CN">{t('appName')}</span>
            {subtitle && <small className="brand-subtitle">{subtitle}</small>}
          </span>
        </Link>
        <button className="pill language-toggle" type="button"
          aria-label={t('languageToggle') + ' · ' + t('englishMode')}
          aria-pressed={language === 'en'} onClick={toggleLanguage}>{t('languageToggle')}</button>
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

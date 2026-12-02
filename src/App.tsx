import { HashRouter, Link, Route, Routes, useNavigate } from 'react-router'
import { Icon, type IconName } from './components/Icon'
import { Card, DayChip, PageTitle, PillButton, StopCard, TabBar } from './components/Shell'
import { GroupPage, JoinPage, TripHome } from './trips/Trips'
import { LanguageProvider, useT } from './i18n/Language'

const tabs = [
  { path: '/plan', title: 'plan', icon: 'plan', empty: 'planEmpty' },
  { path: '/budget', title: 'budget', icon: 'budget', empty: 'budgetEmpty' },
  { path: '/pack', title: 'pack', icon: 'pack', empty: 'packEmpty' },
  { path: '/scraps', title: 'scraps', icon: 'scraps', empty: 'scrapsEmpty' },
  { path: '/notes', title: 'notes', icon: 'notes', empty: 'notesEmpty' },
  { path: '/timeline', title: 'timeline', icon: 'timeline', empty: 'timelineEmpty' },
] as const

function EmptyCard({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Card className="empty-card">
      <div className="empty-inner">
        <span className="empty-icon"><Icon name={icon} /></span>
        <h2>{text}</h2>
      </div>
    </Card>
  )
}

function Home() {
  const navigate = useNavigate()
  const { t } = useT()

  return (
    <>
      <PageTitle>{t('home')}</PageTitle>
      <TripHome />
      <PillButton onClick={() => navigate('/plan')}>{t('viewSamplePlan')} <Icon name="arrow" /></PillButton>
    </>
  )
}

function TabPage({ tab }: { tab: (typeof tabs)[number] }) {
  const { t } = useT()

  return (
    <>
      <PageTitle>{t(tab.title)}</PageTitle>
      {tab.icon === 'budget' && <p className="estimate">{t('estimate')}</p>}
      <EmptyCard icon={tab.icon} text={t(tab.empty)} />
      {tab.icon === 'plan' && (
        <section className="sample-section" aria-labelledby="sample-heading">
          <div className="sample-heading">
            <h2 id="sample-heading">{t('samplePlan')}</h2>
            <DayChip>{t('sampleDay')}</DayChip>
          </div>
          <StopCard time={t('sampleTime')} title={t('sampleStop')}>{t('sampleDescription')}</StopCard>
        </section>
      )}
    </>
  )
}

export default function App() {
  return <LanguageProvider><TripShell /></LanguageProvider>
}

function TripShell() {
  const { language, toggleLanguage, t } = useT()
  const subtitle = t('appSubtitle')

  return (
    <HashRouter>
      <div className="app-shell">
        <header className="app-header">
          <Link className="brand" to="/">
            <span className="brand-icon"><Icon name="compass" /></span>
            <span>
              <span lang="zh-CN">{t('appName')}</span>
              {subtitle && <small className="brand-subtitle">{subtitle}</small>}
            </span>
          </Link>
          <div className="header-actions">
            <button
              className="pill language-toggle"
              type="button"
              aria-label={t('languageToggle') + ' · ' + t('englishMode')}
              aria-pressed={language === 'en'}
              onClick={toggleLanguage}
            >
              {t('languageToggle')}
            </button>
            <Link className="pill profile-link" to="/profile">
              <Icon name="profile" /> {t('profile')}
            </Link>
          </div>
        </header>
        <main className="page">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route path="/groups/:id" element={<GroupPage />} />
            <Route path="/profile" element={
              <>
                <PageTitle>{t('profile')}</PageTitle>
                <EmptyCard icon="profile" text={t('profileEmpty')} />
              </>
            } />
            {tabs.map((tab) => <Route key={tab.path} path={tab.path} element={<TabPage tab={tab} />} />)}
            <Route path="*" element={
              <>
                <PageTitle>{t('notFound')}</PageTitle>
                <Link className="pill" to="/">{t('backHome')}</Link>
              </>
            } />
          </Routes>
        </main>
        <TabBar tabs={tabs} />
      </div>
    </HashRouter>
  )
}

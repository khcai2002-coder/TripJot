import { HashRouter, Link, Route, Routes, useNavigate } from 'react-router'
import { Icon, type IconName } from './components/Icon'
import { Card, DayChip, PageTitle, PillButton, StopCard, TabBar } from './components/Shell'

const tabs = [
  { path: '/plan', title: '行程', icon: 'plan', empty: '暂无行程' },
  { path: '/budget', title: '预算', icon: 'budget', empty: '暂无预算预估' },
  { path: '/pack', title: '清单', icon: 'pack', empty: '暂无清单' },
  { path: '/scraps', title: '相册', icon: 'scraps', empty: '暂无照片' },
  { path: '/notes', title: '讨论', icon: 'notes', empty: '暂无讨论' },
  { path: '/timeline', title: '时间线', icon: 'timeline', empty: '暂无时间线记录' },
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

  return (
    <>
      <PageTitle>旅行提议</PageTitle>
      <EmptyCard icon="compass" text="暂无旅行提议" />
      <PillButton onClick={() => navigate('/plan')}>查看行程示例 <Icon name="arrow" /></PillButton>
    </>
  )
}

function TabPage({ tab }: { tab: (typeof tabs)[number] }) {
  return (
    <>
      <PageTitle>{tab.title}</PageTitle>
      {tab.icon === 'budget' && <p className="estimate">预估</p>}
      <EmptyCard icon={tab.icon} text={tab.empty} />
      {tab.icon === 'plan' && (
        <section className="sample-section" aria-labelledby="sample-heading">
          <div className="sample-heading">
            <h2 id="sample-heading">行程示例</h2>
            <DayChip>周一 23</DayChip>
          </div>
          <StopCard time="09:30" title="示例站点">在海边灯塔集合，沿步道散步。</StopCard>
        </section>
      )}
    </>
  )
}

export default function App() {
  return (
    <HashRouter>
      <div className="app-shell">
        <header className="app-header">
          <Link className="brand" to="/">
            <span className="brand-icon"><Icon name="compass" /></span>
            <span>旅伴</span>
          </Link>
          <Link className="pill profile-link" to="/profile">
            <Icon name="profile" /> 我的资料
          </Link>
        </header>
        <main className="page">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/profile" element={
              <>
                <PageTitle>我的资料</PageTitle>
                <EmptyCard icon="profile" text="暂无个人资料" />
              </>
            } />
            {tabs.map((tab) => <Route key={tab.path} path={tab.path} element={<TabPage tab={tab} />} />)}
            <Route path="*" element={
              <>
                <PageTitle>页面未找到</PageTitle>
                <Link className="pill" to="/">返回旅行提议</Link>
              </>
            } />
          </Routes>
        </main>
        <TabBar tabs={tabs} />
      </div>
    </HashRouter>
  )
}

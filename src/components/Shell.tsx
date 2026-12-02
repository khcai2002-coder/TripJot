import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { NavLink } from 'react-router'
import { Icon, type IconName } from './Icon'

export function Card({ className = '', ...props }: ComponentPropsWithoutRef<'article'>) {
  return <article className={`card ${className}`} {...props} />
}

export function PillButton(props: Omit<ComponentPropsWithoutRef<'button'>, 'className' | 'type'>) {
  return <button className="pill pill-button" type="button" {...props} />
}

export function DayChip({ children }: { children: ReactNode }) {
  return <span className="day-chip">{children}</span>
}

export function StopCard({ time, title, children }: {
  time: string
  title: string
  children: ReactNode
}) {
  return (
    <Card className="stop-card" aria-label={title}>
      <span className="stop-icon"><Icon name="pin" /></span>
      <div className="stop-content">
        <div className="stop-meta">
          <time dateTime={time}>{time}</time>
          <span className="sample-label">示例</span>
        </div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </Card>
  )
}

export function TabBar({ tabs }: {
  tabs: readonly { path: string; title: string; icon: IconName }[]
}) {
  return (
    <nav className="tab-bar" aria-label="旅行导航">
      {tabs.map(({ path, title, icon }) => (
        <NavLink key={path} to={path} end>
          <Icon name={icon} />
          <span>{title}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="page-title"><span>{children}</span></h1>
}

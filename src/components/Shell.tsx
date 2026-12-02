import type { ComponentPropsWithoutRef, ReactNode } from 'react'

export function Card({ className = '', ...props }: ComponentPropsWithoutRef<'article'>) {
  return <article className={`card ${className}`} {...props} />
}

export function PillButton(props: Omit<ComponentPropsWithoutRef<'button'>, 'className' | 'type'>) {
  return <button className="pill pill-button" type="button" {...props} />
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="page-title"><span>{children}</span></h1>
}

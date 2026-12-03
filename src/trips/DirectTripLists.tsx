import { useId, useRef, useState, type FormEvent } from 'react'
import { useT } from '../i18n/Language'
import type { DiscussionAction, DiscussionSnapshot } from './phase4'
import './direct-trip-lists.css'

type Props = {
  snapshot: DiscussionSnapshot
  perform: (action: DiscussionAction) => Promise<boolean>
  manage?: boolean
}

type BudgetCategory = DiscussionSnapshot['budget'][number]['category']
type Copy = typeof dictionary.en | typeof dictionary.zh

const dictionary = {
  zh: {
    checklist: '旅行待办', addTask: '添加待办', task: '待办事项', noTasks: '还没有待办事项。',
    tick: '勾选', untick: '取消勾选', tickedBy: '已勾选：', pendingMigration: '群组尚未升级多人勾选。', unknown: '成员',
    budget: '预算清单', addBudget: '添加预算', noBudget: '还没有预算项目。',
    entry: '项目名称', category: '类别', amount: '金额', currency: '货币代码',
    arrangement: '来自行程安排', missingCurrency: '未填写货币，不计入合计',
    total: '合计', noTotal: '—', estimates: '仅供估算，不作分账。',
    notes: '已采纳的预算备注', notesInfo: '备注不计入直接预算合计。',
    save: '保存', cancel: '取消', edit: '编辑', remove: '删除',
    invalidTask: '请输入不超过 200 字的待办事项。',
    invalidBudget: '请填写项目名称、有效金额及三字母货币代码。',
    failed: '未能保存，请重试。',
    categories: { flight: '机票', stay: '住宿', food: '餐饮', play: '活动', other: '其他' },
  },
  en: {
    checklist: 'Checklist', addTask: 'Add checklist item', task: 'Checklist item', noTasks: 'No checklist items yet.',
    tick: 'Tick', untick: 'Untick', tickedBy: 'Ticked by ', pendingMigration: 'This group has not enabled member-by-member checks yet.', unknown: 'Member',
    budget: 'Estimated budget', addBudget: 'Add budget entry', noBudget: 'No budget entries yet.',
    entry: 'Entry name', category: 'Category', amount: 'Amount', currency: 'Currency code',
    arrangement: 'From trip arrangement', missingCurrency: 'No currency set; not included in totals',
    total: 'Total', noTotal: '—', estimates: 'Estimates only. No expense splitting.',
    notes: 'Adopted budget notes', notesInfo: 'Notes are not included in the direct budget total.',
    save: 'Save', cancel: 'Cancel', edit: 'Edit', remove: 'Delete',
    invalidTask: 'Enter a checklist item of up to 200 characters.',
    invalidBudget: 'Enter an item name, a valid amount, and a three-letter currency code.',
    failed: 'Could not save the change. Please try again.',
    categories: { flight: 'Flights', stay: 'Accommodation', food: 'Food', play: 'Activities', other: 'Other' },
  },
} as const

const categories = ['flight', 'stay', 'food', 'play', 'other'] as const satisfies readonly BudgetCategory[]

function presentAmount(amount: number, currency: string, language: 'zh' | 'en') {
  return new Intl.NumberFormat(language === 'zh' ? 'zh-CN' : 'en', {
    style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 2,
  }).format(amount)
}

function useMutation(perform: Props['perform'], failed: string) {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: DiscussionAction) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const ok = await perform(action)
      if (!ok) setError(failed)
      return ok
    } catch {
      setError(failed)
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return { busy, error, setError, run }
}

function RowActions({ name, copy, busy, edit, remove }: {
  name: string; copy: Copy; busy: boolean; edit: () => void; remove: () => void
}) {
  return <div className="direct-trip-row-actions">
    <button type="button" aria-label={copy.edit + ': ' + name} disabled={busy} onClick={edit}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 19 1-4 10-10 3 3-10 10zM14 7l3 3" />
      </svg>
    </button>
    <button type="button" aria-label={copy.remove + ': ' + name} disabled={busy} onClick={remove}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 7h14M9 7l1-3h4l1 3M7 7l1 13h8l1-13M10 10v6m4-6v6" />
      </svg>
    </button>
  </div>
}

function FormActions({ copy, busy, cancel }: { copy: Copy; busy: boolean; cancel: () => void }) {
  return <div className="direct-trip-form-actions">
    <button type="submit" className="direct-trip-save" disabled={busy}>{copy.save}</button>
    <button type="button" disabled={busy} onClick={cancel}>{copy.cancel}</button>
  </div>
}

function Checklist({ snapshot, perform, copy, manage = false }: Props & { copy: Copy }) {
  const heading = useId()
  const { busy, error, setError, run } = useMutation(perform, copy.failed)
  const [editor, setEditor] = useState<{ id?: string; text: string } | null>(null)
  const open = (next: typeof editor) => { setError(''); setEditor(next) }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const clean = editor.text.trim()
    if (!clean || clean.length > 200) { setError(copy.invalidTask); return }
    if (await run({ kind: 'saveChecklist', ...(editor.id ? { id: editor.id } : {}), text: clean })) setEditor(null)
  }

  return <section className="direct-trip-card trip-checklist" aria-labelledby={heading}>
    <header className="direct-trip-heading">
      <h2 id={heading}>{copy.checklist}</h2>
      {manage && !editor && <button type="button" disabled={busy} onClick={() => open({ text: '' })}>{copy.addTask}</button>}
    </header>
    {manage && editor && <form className="direct-trip-form" onSubmit={event => void save(event)}>
      <label>{copy.task}<input required maxLength={200} value={editor.text} disabled={busy} autoFocus
        onChange={event => setEditor({ ...editor, text: event.target.value })} /></label>
      <FormActions copy={copy} busy={busy} cancel={() => open(null)} />
    </form>}
    {error && <p className="direct-trip-error" role="alert">{error}</p>}
    {!snapshot.checklist.length && <p className="direct-trip-muted">{copy.noTasks}</p>}
    <ul className="direct-trip-rows">
      {snapshot.checklist.map(row => {
        const tickers = row.ticked_members ?? (row.ticked_by ? [row.ticked_by] : [])
        const mine = tickers.includes(snapshot.memberId)
        const legacyLocked = row.ticked_members === undefined && !mine && tickers.length > 0
        const avatars = tickers.filter(id => id !== snapshot.memberId).map(id => ({
          id, name: snapshot.members.find(member => member.id === id)?.display_name || copy.unknown,
        }))
        return <li key={row.id} className={'direct-trip-row direct-trip-task ' + (manage ? 'direct-trip-task-manage' : 'direct-trip-task-personal')}>
          {!manage && <button type="button" className="direct-trip-tick" aria-pressed={mine}
            aria-label={(mine ? copy.untick : copy.tick) + ': ' + row.text} disabled={busy || legacyLocked}
            title={legacyLocked ? copy.pendingMigration : undefined} onClick={() => {
              void run({ kind: 'tickChecklist', id: row.id, ticked: !mine })
            }}>
            {mine ? <span className="direct-trip-ticked" aria-hidden="true">✓</span>
              : <span className="direct-trip-unticked" aria-hidden="true"><span /></span>}
          </button>}
          <div className="direct-trip-task-label">
            <span className="direct-trip-row-name">{row.text}</span>
            {!!avatars.length && <span className="direct-trip-members">
              {avatars.map(({ id, name }) => <span key={id} className="direct-trip-member" role="img"
                title={copy.tickedBy + name} aria-label={copy.tickedBy + name}>
                {Array.from(name.trim())[0]?.toLocaleUpperCase() || '?'}
              </span>)}
            </span>}
          </div>
          {manage && <RowActions name={row.text} copy={copy} busy={busy} edit={() => open({ id: row.id, text: row.text })}
            remove={() => { void run({ kind: 'removeChecklist', id: row.id }) }} />}
        </li>
      })}
    </ul>
  </section>
}

function Budget({ snapshot, perform, copy, language, manage = false }: Props & { copy: Copy; language: 'zh' | 'en' }) {
  const heading = useId()
  const { busy, error, setError, run } = useMutation(perform, copy.failed)
  const [editor, setEditor] = useState<{ id?: string; title: string; category: BudgetCategory; amount: string; currency: string } | null>(null)
  const open = (next: typeof editor) => { setError(''); setEditor(next) }

  // The itinerary snapshot contains only accepted items. Derive estimates
  // from it so direct and voted arrangements share the same budget behavior
  // without adding another database row or showing pending/rejected proposals.
  const arrangements = snapshot.items.flatMap(item =>
    item.arrangement === true && item.cost_estimate != null
      ? [{ id: item.id, title: item.title, amount: Number(item.cost_estimate), currency: item.currency }]
      : [])
  const totals = new Map<string, number>()
  for (const row of [...snapshot.budget, ...arrangements]) {
    if (row.currency) {
      totals.set(row.currency, (totals.get(row.currency) ?? 0) + Math.round(Number(row.amount) * 100))
    }
  }
  const notes = snapshot.items.filter(item => item.type === 'budget_note')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const title = editor.title.trim()
    const amount = Number(editor.amount)
    const currency = editor.currency.trim().toUpperCase()
    if (!title || title.length > 100 || !editor.amount.trim() || !Number.isFinite(amount) || amount < 0
        || amount >= 1_000_000_000 || !/^\d+(?:\.\d{1,2})?$/.test(editor.amount) || !/^[A-Z]{3}$/.test(currency)) {
      setError(copy.invalidBudget)
      return
    }
    if (await run({
      kind: 'saveBudget', ...(editor.id ? { id: editor.id } : {}),
      entry: { title, category: editor.category, amount, currency },
    })) setEditor(null)
  }

  return <section className="direct-trip-card trip-budget" aria-labelledby={heading}>
    <header className="direct-trip-heading">
      <h2 id={heading}>{copy.budget}</h2>
      {manage && !editor && <button type="button" disabled={busy}
        onClick={() => open({ title: '', category: 'other', amount: '', currency: snapshot.budget[0]?.currency ?? '' })}>{copy.addBudget}</button>}
    </header>
    <p className="direct-trip-muted">{copy.estimates}</p>
    {manage && editor && <form className="direct-trip-form direct-trip-budget-form" onSubmit={event => void save(event)}>
      <label className="direct-trip-full">{copy.entry}
        <input required maxLength={100} value={editor.title} disabled={busy} autoFocus
          onChange={event => setEditor({ ...editor, title: event.target.value })} />
      </label>
      <label className="direct-trip-full">{copy.category}
        <select value={editor.category} disabled={busy}
          onChange={event => setEditor({ ...editor, category: event.target.value as BudgetCategory })}>
          {categories.map(category => <option key={category} value={category}>{copy.categories[category]}</option>)}
        </select>
      </label>
      <label>{copy.amount}
        <input type="number" required min="0" max="999999999.99" step=".01" inputMode="decimal" value={editor.amount} disabled={busy}
          onChange={event => setEditor({ ...editor, amount: event.target.value })} />
      </label>
      <label>{copy.currency}
        <input required maxLength={3} pattern="[A-Za-z]{3}" placeholder="MYR" value={editor.currency} disabled={busy}
          autoCapitalize="characters" spellCheck={false} onChange={event => setEditor({ ...editor, currency: event.target.value })} />
      </label>
      <FormActions copy={copy} busy={busy} cancel={() => open(null)} />
    </form>}
    {error && <p className="direct-trip-error" role="alert">{error}</p>}
    {!snapshot.budget.length && !arrangements.length && <p className="direct-trip-muted">{copy.noBudget}</p>}
    <ul className="direct-trip-rows">
      {snapshot.budget.map(row => <li key={'manual-' + row.id} className={manage ? "direct-trip-row" : "direct-trip-row direct-trip-budget-result"}>
        <div className="direct-trip-row-name">
          <strong>{row.title}</strong>
          <span className="direct-trip-subtitle">{copy.categories[row.category]} · {presentAmount(Number(row.amount), row.currency, language)}</span>
        </div>
        {manage && <RowActions name={row.title} copy={copy} busy={busy}
          edit={() => open({ id: row.id, title: row.title, category: row.category, amount: String(row.amount), currency: row.currency })}
          remove={() => { void run({ kind: 'removeBudget', id: row.id }) }} />}
      </li>)}
      {arrangements.map(row => <li key={'arrangement-' + row.id}
        className="direct-trip-row direct-trip-budget-result direct-trip-arrangement-estimate">
        <div className="direct-trip-row-name">
          <strong>{row.title}</strong>
          <span className="direct-trip-subtitle">{copy.arrangement} · {row.currency
            ? presentAmount(row.amount, row.currency, language)
            : <>{new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(row.amount)} · {copy.missingCurrency}</>}</span>
        </div>
      </li>)}
    </ul>
    <div className="direct-trip-total" role="status" aria-label={copy.total}>
      <strong>{copy.total}</strong>
      {totals.size ? <ul>{[...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, cents]) => {
        return <li key={currency}>{presentAmount(cents / 100, currency, language)}</li>
      })}</ul> : <span>{copy.noTotal}</span>}
    </div>
    {!!notes.length && <div className="direct-trip-budget-notes">
      <h3>{copy.notes}</h3>
      <p className="direct-trip-muted">{copy.notesInfo}</p>
      <ul>{notes.map(note => <li key={note.id}>
        <strong>{note.title}</strong>
        {note.body && <p>{note.body}</p>}
        {note.cost_estimate !== null && note.currency && <p>{presentAmount(Number(note.cost_estimate), note.currency, language)}</p>}
      </li>)}</ul>
    </div>}
  </section>
}

export function DirectTripLists(props: Props) {
  const { language } = useT()
  const copy = dictionary[language]
  return <div className="direct-trip-lists">
    <Checklist {...props} copy={copy} />
    <Budget {...props} copy={copy} language={language} />
  </div>
}

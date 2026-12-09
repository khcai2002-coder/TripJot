import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useT, type Language } from '../i18n/Language'
import { formatListJoin, getLanguageMeta } from '../i18n/locale'
import type { DiscussionAction, DiscussionSnapshot, ReminderAudience } from './phase4'
import './direct-trip-lists.css'

type Props = {
  snapshot: DiscussionSnapshot
  perform: (action: DiscussionAction) => Promise<boolean>
  manage?: boolean
  section?: 'checklist' | 'budget'
  readOnly?: boolean
}

type BudgetCategory = DiscussionSnapshot['budget'][number]['category']

const dictionary = {
  zh: {
    checklist: '旅行待办', addTask: '添加待办', task: '待办事项', noTasks: '还没有待办事项。',
    tick: '勾选', untick: '取消勾选', tickedBy: '已勾选：', pendingMigration: '群组尚未升级多人勾选。', unknown: '成员',
    budget: '预算清单', editBudget: '修改', noBudget: '还没有预算项目。',
    noBudgetEdit: '没有可修改的手动预算。新增安排填写费用后，费用会自动出现在这里。',
    setReminder: '设置提醒', editReminder: '修改提醒', clearReminder: '取消提醒',
    reminderTime: '提醒时间（本地时间）', reminderAudience: '提醒对象', all: '全组成员', self: '仅自己', members: '指定成员',
    chooseMembers: '选择要提醒的成员', missingMembers: '请至少选择一位成员。',
    reminderInfo: '到时间会在旅伴的旅行待办里显示提醒，关闭网站时不会收到推送。',
    reminderUnavailable: '此小组尚未启用待办提醒。', reminderDue: '待办提醒已到时间', reminderElapsed: '提醒时间已过',
    reminderScheduled: '已设置提醒', invalidReminder: '请选择未来的提醒时间。',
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
  'zh-TW': {
    checklist: '旅行待辦', addTask: '新增待辦', task: '待辦事項', noTasks: '還沒有待辦事項。',
    tick: '勾選', untick: '取消勾選', tickedBy: '已勾選：', pendingMigration: '群組尚未升級多人勾選。', unknown: '成員',
    budget: '預算清單', editBudget: '修改', noBudget: '還沒有預算項目。',
    noBudgetEdit: '沒有可修改的手動預算。新增安排填寫費用後，費用會自動出現在這裡。',
    setReminder: '設定提醒', editReminder: '修改提醒', clearReminder: '取消提醒',
    reminderTime: '提醒時間（當地時間）', reminderAudience: '提醒對象', all: '全組成員', self: '僅自己', members: '指定成員',
    chooseMembers: '選擇要提醒的成員', missingMembers: '請至少選擇一位成員。',
    reminderInfo: '到時間會在旅伴的旅行待辦裡顯示提醒，關閉網站時不會收到推播。',
    reminderUnavailable: '此小組尚未啟用待辦提醒。', reminderDue: '待辦提醒已到時間', reminderElapsed: '提醒時間已過',
    reminderScheduled: '已設定提醒', invalidReminder: '請選擇未來的提醒時間。',
    entry: '項目名稱', category: '類別', amount: '金額', currency: '貨幣代碼',
    arrangement: '來自行程安排', missingCurrency: '未填寫貨幣，不計入合計',
    total: '合計', noTotal: '—', estimates: '僅供估算，不作分帳。',
    notes: '已採納的預算備註', notesInfo: '備註不計入直接預算合計。',
    save: '儲存', cancel: '取消', edit: '編輯', remove: '刪除',
    invalidTask: '請輸入不超過 200 字的待辦事項。',
    invalidBudget: '請填寫項目名稱、有效金額及三字母貨幣代碼。',
    failed: '未能儲存，請重試。',
    categories: { flight: '機票', stay: '住宿', food: '餐飲', play: '活動', other: '其他' },
  },
  en: {
    checklist: 'Checklist', addTask: 'Add checklist item', task: 'Checklist item', noTasks: 'No checklist items yet.',
    tick: 'Tick', untick: 'Untick', tickedBy: 'Ticked by ', pendingMigration: 'This group has not enabled member-by-member checks yet.', unknown: 'Member',
    budget: 'Estimated budget', editBudget: 'Edit', noBudget: 'No budget entries yet.',
    noBudgetEdit: 'There are no manual estimates to edit. Costs entered on arrangements show up here automatically.',
    setReminder: 'Set reminder', editReminder: 'Edit reminder', clearReminder: 'Remove reminder',
    reminderTime: 'Reminder time (local time)', reminderAudience: 'Remind', all: 'Everyone in the group', self: 'Only me', members: 'Specific members',
    chooseMembers: 'Choose members to remind', missingMembers: 'Choose at least one member.',
    reminderInfo: 'Due reminders appear in the trip checklist. No push notifications are sent when the site is closed.',
    reminderUnavailable: 'Reminders are not enabled for this group yet.', reminderDue: 'Checklist reminder due', reminderElapsed: 'Reminder time passed',
    reminderScheduled: 'Reminder scheduled', invalidReminder: 'Choose a reminder time in the future.',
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
  ja: {
    checklist: '持ち物・やること', addTask: '項目を追加', task: 'チェック項目', noTasks: 'まだチェック項目はありません。',
    tick: 'チェック', untick: 'チェックを外す', tickedBy: 'チェック済み：', pendingMigration: 'このグループでは個別チェックがまだ有効ではありません。', unknown: 'メンバー',
    budget: '予算リスト', editBudget: '編集', noBudget: 'まだ予算項目はありません。',
    noBudgetEdit: '編集できる手動予算はありません。予定に入力した費用は自動でここに表示されます。',
    setReminder: 'リマインダー設定', editReminder: 'リマインダー変更', clearReminder: 'リマインダー解除',
    reminderTime: '通知日時（現地時間）', reminderAudience: '通知対象', all: '全員', self: '自分のみ', members: '特定のメンバー',
    chooseMembers: '通知するメンバーを選択', missingMembers: '1 人以上のメンバーを選択してください。',
    reminderInfo: '時間になるとチェックリスト内に表示されます。サイトを閉じている間のプッシュ通知はありません。',
    reminderUnavailable: 'このグループではリマインダー機能がまだ有効ではありません。', reminderDue: 'リマインダーの時間です', reminderElapsed: 'リマインダー時刻を過ぎました',
    reminderScheduled: 'リマインダー設定済み', invalidReminder: '未来の日時を選択してください。',
    entry: '項目名', category: 'カテゴリ', amount: '金額', currency: '通貨コード',
    arrangement: '予定から自動反映', missingCurrency: '通貨未設定のため合計外',
    total: '合計', noTotal: '—', estimates: '目安専用です。割り勘計算は行いません。',
    notes: '採用された予算メモ', notesInfo: 'メモは予算合計に含まれません。',
    save: '保存', cancel: 'キャンセル', edit: '編集', remove: '削除',
    invalidTask: '200 文字以内で項目を入力してください。',
    invalidBudget: '項目名・有効な金額・英字 3 文字の通貨コードを入力してください。',
    failed: '保存できませんでした。もう一度お試しください。',
    categories: { flight: '航空券', stay: '宿泊', food: '食事', play: '観光・体験', other: 'その他' },
  },
  ko: {
    checklist: '여행 체크리스트', addTask: '항목 추가', task: '체크리스트 항목', noTasks: '아직 체크리스트 항목이 없습니다.',
    tick: '체크', untick: '체크 해제', tickedBy: '체크함: ', pendingMigration: '이 그룹은 개별 체크 기능이 아직 활성화되지 않았습니다.', unknown: '멤버',
    budget: '예산 목록', editBudget: '수정', noBudget: '아직 예산 항목이 없습니다.',
    noBudgetEdit: '수정할 수동 예산이 없습니다. 일정에 입력한 비용은 자동으로 이곳에 표시됩니다.',
    setReminder: '알림 설정', editReminder: '알림 수정', clearReminder: '알림 삭제',
    reminderTime: '알림 시간 (현지 시간)', reminderAudience: '알림 대상', all: '그룹 전체', self: '나만 보기', members: '특정 멤버',
    chooseMembers: '알림을 받을 멤버 선택', missingMembers: '최소 한 명의 멤버를 선택하세요.',
    reminderInfo: '시간이 되면 체크리스트에 알림이 표시됩니다. 사이트를 닫으면 푸시 알림은 전송되지 않습니다.',
    reminderUnavailable: '이 그룹에서는 아직 알림 기능이 활성화되지 않았습니다.', reminderDue: '체크리스트 알림 시간입니다', reminderElapsed: '알림 시간이 지났습니다',
    reminderScheduled: '알림 예약됨', invalidReminder: '미래의 알림 시간을 선택하세요.',
    entry: '항목명', category: '분류', amount: '금액', currency: '통화 코드',
    arrangement: '일정에서 자동 반영', missingCurrency: '통화 미지정 · 합계 제외',
    total: '합계', noTotal: '—', estimates: '참고용 예상 금액이며 정산 기능은 제공하지 않습니다.',
    notes: '채택된 예산 메모', notesInfo: '메모는 예산 합계에 포함되지 않습니다.',
    save: '저장', cancel: '취소', edit: '편집', remove: '삭제',
    invalidTask: '200자 이내로 항목을 입력하세요.',
    invalidBudget: '항목명, 유효한 금액, 영문 3자리 통화 코드를 입력하세요.',
    failed: '변경 사항을 저장하지 못했습니다. 다시 시도해 주세요.',
    categories: { flight: '항공권', stay: '숙소', food: '식비', play: '활동', other: '기타' },
  },
  ms: {
    checklist: 'Senarai semak', addTask: 'Tambah item senarai semak', task: 'Item senarai semak', noTasks: 'Belum ada item senarai semak.',
    tick: 'Tandakan', untick: 'Nyahtanda', tickedBy: 'Ditanda oleh ', pendingMigration: 'Kumpulan ini belum mengaktifkan semakan mengikut ahli.', unknown: 'Ahli',
    budget: 'Anggaran bajet', editBudget: 'Edit', noBudget: 'Belum ada item bajet.',
    noBudgetEdit: 'Tiada anggaran manual untuk diedit. Kos pada susunan perjalanan akan muncul di sini secara automatik.',
    setReminder: 'Tetapkan peringatan', editReminder: 'Edit peringatan', clearReminder: 'Buang peringatan',
    reminderTime: 'Masa peringatan (waktu tempatan)', reminderAudience: 'Ingatkan', all: 'Semua ahli kumpulan', self: 'Saya sahaja', members: 'Ahli tertentu',
    chooseMembers: 'Pilih ahli untuk diingatkan', missingMembers: 'Pilih sekurang-kurangnya seorang ahli.',
    reminderInfo: 'Peringatan yang tiba akan muncul dalam senarai semak perjalanan. Tiada notifikasi tolak dihantar apabila laman ditutup.',
    reminderUnavailable: 'Peringatan belum diaktifkan untuk kumpulan ini.', reminderDue: 'Peringatan senarai semak telah tiba', reminderElapsed: 'Masa peringatan telah berlalu',
    reminderScheduled: 'Peringatan dijadualkan', invalidReminder: 'Pilih masa peringatan pada masa hadapan.',
    entry: 'Nama item', category: 'Kategori', amount: 'Jumlah', currency: 'Kod mata wang',
    arrangement: 'Daripada susunan perjalanan', missingCurrency: 'Tiada mata wang; tidak termasuk dalam jumlah',
    total: 'Jumlah', noTotal: '—', estimates: 'Anggaran sahaja. Tiada pembahagian bil.',
    notes: 'Nota bajet diterima', notesInfo: 'Nota tidak termasuk dalam jumlah bajet langsung.',
    save: 'Simpan', cancel: 'Batal', edit: 'Edit', remove: 'Padam',
    invalidTask: 'Masukkan item senarai semak sehingga 200 aksara.',
    invalidBudget: 'Masukkan nama item, jumlah yang sah dan kod mata wang tiga huruf.',
    failed: 'Tidak dapat menyimpan perubahan. Sila cuba lagi.',
    categories: { flight: 'Penerbangan', stay: 'Penginapan', food: 'Makanan', play: 'Aktiviti', other: 'Lain-lain' },
  },
} as const satisfies Record<Language, Record<string, unknown>>

type Copy = (typeof dictionary)[Language]

const categories = ['flight', 'stay', 'food', 'play', 'other'] as const satisfies readonly BudgetCategory[]

function presentAmount(amount: number, currency: string, language: Language) {
  return new Intl.NumberFormat(getLanguageMeta(language).intlLocale, {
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

function FormActions({ copy, busy, cancel, remove }: { copy: Copy; busy: boolean; cancel: () => void; remove?: () => void }) {
  return <div className="direct-trip-form-actions">
    <button type="submit" className="direct-trip-save" disabled={busy}>{copy.save}</button>
    <button type="button" disabled={busy} onClick={cancel}>{copy.cancel}</button>
    {remove && <button type="button" className="direct-trip-remove" disabled={busy} onClick={remove}>{copy.remove}</button>}
  </div>
}

type ReminderEditor = { id: string; value: string; audience: ReminderAudience; existing: boolean; memberIds: string[] }

function localDateTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

function visibleReminders(snapshot: DiscussionSnapshot, manage: boolean) {
  return snapshot.reminders?.filter(row => row.audience === 'all' || (row.audience === 'self' && row.owner_member_id === snapshot.memberId)
    || (row.audience === 'members' && (row.recipient_member_ids?.includes(snapshot.memberId)
      || (manage && row.owner_member_id === snapshot.memberId))))
}

/** Reminders that are due for the current member, as shown with "Checklist reminder due" in the trip checklist. */
export function dueReminders(snapshot: DiscussionSnapshot, now: number) {
  // Items the viewer has already ticked no longer count as due for them.
  const ids = new Set(snapshot.checklist.filter(row =>
    !(row.ticked_members ?? (row.ticked_by ? [row.ticked_by] : [])).includes(snapshot.memberId)).map(row => row.id))
  return (visibleReminders(snapshot, false) ?? []).filter(row => {
    const time = Date.parse(row.remind_at)
    return ids.has(row.checklist_item_id) && Number.isFinite(time) && time <= now
      && (row.audience !== 'members' || !!row.recipient_member_ids?.includes(snapshot.memberId))
  })
}

function Checklist({ snapshot, perform, copy, language, manage = false, readOnly = false }: Props & { copy: Copy; language: Language }) {
  const heading = useId()
  const { busy, error, setError, run } = useMutation(perform, copy.failed)
  const [editor, setEditor] = useState<{ id?: string; text: string } | null>(null)
  const [reminderEditor, setReminderEditor] = useState<ReminderEditor | null>(null)
  const [now, setNow] = useState(Date.now)
  const reminders = visibleReminders(snapshot, manage)
  const firstFuture = reminders?.reduce((next, row) => {
    const time = Date.parse(row.remind_at)
    return time > now ? Math.min(next, time) : next
  }, Infinity) ?? Infinity
  useEffect(() => {
    if (!Number.isFinite(firstFuture)) return
    const refresh = () => setNow(Date.now())
    const handle = window.setTimeout(refresh, Math.max(0, Math.min(60_000, firstFuture - Date.now())))
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(handle)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now, firstFuture])
  const open = (next: typeof editor) => { setError(''); setReminderEditor(null); setEditor(next) }
  const showDate = new Intl.DateTimeFormat(getLanguageMeta(language).intlLocale, { dateStyle: 'medium', timeStyle: 'short' })
  const openReminder = (id: string) => {
    const owned = reminders?.find(row => row.checklist_item_id === id && row.owner_member_id === snapshot.memberId)
    setError('')
    setEditor(null)
    setReminderEditor({ id, value: owned ? localDateTime(owned.remind_at) : '', audience: owned?.audience ?? 'self',
      existing: !!owned, memberIds: owned?.recipient_member_ids ?? [] })
  }

  async function saveReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reminderEditor) return
    const timestamp = new Date(reminderEditor.value)
    if (!Number.isFinite(timestamp.getTime()) || timestamp.getTime() <= Date.now()
      || localDateTime(timestamp.toISOString()) !== reminderEditor.value) { setError(copy.invalidReminder); return }
    const memberIds = snapshot.members.filter(member => reminderEditor.memberIds.includes(member.id)).map(member => member.id)
    if (reminderEditor.audience === 'members' && memberIds.length === 0) { setError(copy.missingMembers); return }
    if (await run({ kind: 'setReminder', id: reminderEditor.id, remindAt: timestamp.toISOString(),
      audience: reminderEditor.audience, ...(reminderEditor.audience === 'members' ? { memberIds } : {}) })) {
      setNow(Date.now())
      setReminderEditor(null)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const clean = editor.text.trim()
    if (!clean || clean.length > 200) { setError(copy.invalidTask); return }
    if (await run({ kind: 'saveChecklist', ...(editor.id ? { id: editor.id } : {}), text: clean })) setEditor(null)
  }

  const editorForm = editor && <form className="direct-trip-form" onSubmit={event => void save(event)}>
    <label>{copy.task}<input required maxLength={200} value={editor.text} disabled={busy} autoFocus
      onChange={event => setEditor({ ...editor, text: event.target.value })} /></label>
    <FormActions copy={copy} busy={busy} cancel={() => open(null)} />
  </form>

  return <section className="direct-trip-card trip-checklist" aria-labelledby={heading}>
    <header className="direct-trip-heading">
      <h2 id={heading}>{copy.checklist}</h2>
      {manage && !editor && <button type="button" disabled={busy} onClick={() => open({ text: '' })}>{copy.addTask}</button>}
    </header>
    {manage && <p className="direct-trip-muted">{reminders ? copy.reminderInfo : copy.reminderUnavailable}</p>}
    {manage && editorForm}
    {error && !reminderEditor && <p className="direct-trip-error" role="alert">{error}</p>}
    {!snapshot.checklist.length && <p className="direct-trip-muted">{copy.noTasks}</p>}
    <ul className="direct-trip-rows">
      {snapshot.checklist.map(row => {
        const tickers = row.ticked_members ?? (row.ticked_by ? [row.ticked_by] : [])
        const mine = tickers.includes(snapshot.memberId)
        const rowReminders = reminders?.filter(reminder => reminder.checklist_item_id === row.id) ?? []
        const reminderLabel = rowReminders.some(reminder => reminder.owner_member_id === snapshot.memberId) ? copy.editReminder : copy.setReminder
        const edit = manage && reminderEditor?.id === row.id ? reminderEditor : null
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
            remove={() => { if (edit) setReminderEditor(null); void run({ kind: 'removeChecklist', id: row.id }) }} />}
          {(rowReminders.length > 0 || (manage && reminders)) && <div className="direct-trip-reminders">
            {rowReminders.map(reminder => {
              const timestamp = Date.parse(reminder.remind_at)
              if (!Number.isFinite(timestamp)) return null
              const due = timestamp <= now
              const notify = due && (reminder.audience !== 'members' || reminder.recipient_member_ids?.includes(snapshot.memberId))
              const recipients = reminder.audience === 'members' ? snapshot.members
                .filter(member => reminder.recipient_member_ids?.includes(member.id)).map(member => member.display_name) : []
              const audienceLabel = copy[reminder.audience] + (recipients.length ? ': ' + formatListJoin(recipients, language) : '')
              return <p key={reminder.owner_member_id} role={notify ? 'status' : undefined} className={notify ? 'direct-trip-reminder-due' : 'direct-trip-muted'}>
                <strong>{notify ? copy.reminderDue : due ? copy.reminderElapsed : copy.reminderScheduled}</strong>
                <span>{audienceLabel} · <time dateTime={reminder.remind_at}>{showDate.format(timestamp)}</time></span>
              </p>
            })}
            {manage && reminders && !edit &&
              <button type="button" className="direct-trip-reminder-button" disabled={busy}
                aria-label={reminderLabel + ': ' + row.text} onClick={() => openReminder(row.id)}>{reminderLabel}</button>}
            {edit && <form className="direct-trip-form direct-trip-reminder-form" onSubmit={event => void saveReminder(event)}>
              <label>{copy.reminderTime}<input type="datetime-local" required autoFocus value={edit.value} disabled={busy}
                onChange={event => setReminderEditor({ ...edit, value: event.target.value })} /></label>
              <label>{copy.reminderAudience}<select value={edit.audience} disabled={busy}
                onChange={event => {
                  const audience = event.target.value
                  if (audience === 'all' || audience === 'self' || audience === 'members') {
                    setError('')
                    setReminderEditor({ ...edit, audience })
                  }
                }}>
                <option value="self">{copy.self}</option>
                <option value="all">{copy.all}</option>
                <option value="members">{copy.members}</option>
              </select></label>
              {edit.audience === 'members' && <fieldset className="direct-trip-reminder-members" disabled={busy}>
                <legend>{copy.chooseMembers}</legend>
                {snapshot.members.map(member => <label key={member.id}>
                  <input type="checkbox" checked={edit.memberIds.includes(member.id)} onChange={event => {
                    setError('')
                    setReminderEditor({ ...edit, memberIds: event.target.checked
                      ? [...edit.memberIds, member.id] : edit.memberIds.filter(id => id !== member.id) })
                  }} />
                  <span>{member.display_name}</span>
                </label>)}
              </fieldset>}
              <FormActions copy={copy} busy={busy} cancel={() => { setError(''); setReminderEditor(null) }} />
              {edit.existing && <button type="button" disabled={busy} className="direct-trip-reminder-button" onClick={() => {
                const existing = rowReminders.find(reminder => reminder.owner_member_id === snapshot.memberId)
                void run({ kind: 'setReminder', id: row.id, remindAt: null, audience: existing?.audience ?? edit.audience })
                  .then(ok => { if (ok) setReminderEditor(null) })
              }}>{copy.clearReminder}</button>}
              {error && <p className="direct-trip-error" role="alert">{error}</p>}
            </form>}
          </div>}
        </li>
      })}
    </ul>
    {!manage && !readOnly && (editorForm || <button type="button" className="direct-trip-add-row" disabled={busy}
      onClick={() => open({ text: '' })}><span aria-hidden="true">＋</span>{copy.addTask}</button>)}
  </section>
}

function Budget({ snapshot, perform, copy, language, manage = false }: Props & { copy: Copy; language: Language }) {
  const heading = useId()
  const { busy, error, setError, run } = useMutation(perform, copy.failed)
  const [editor, setEditor] = useState<{ id: string; title: string; category: BudgetCategory; amount: string; currency: string } | null>(null)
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
      kind: 'saveBudget', id: editor.id,
      entry: { title, category: editor.category, amount, currency },
    })) setEditor(null)
  }

  return <section className="direct-trip-card trip-budget" aria-labelledby={heading}>
    <header className="direct-trip-heading">
      <h2 id={heading}>{copy.budget}</h2>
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
      <FormActions copy={copy} busy={busy} cancel={() => open(null)} remove={() => {
        const id = editor.id
        void run({ kind: 'removeBudget', id }).then(done => { if (done) setEditor(null) })
      }} />
    </form>}
    {error && <p className="direct-trip-error" role="alert">{error}</p>}
    {manage && !snapshot.budget.length ? <p className="direct-trip-muted">{copy.noBudgetEdit}</p>
      : !snapshot.budget.length && !arrangements.length && <p className="direct-trip-muted">{copy.noBudget}</p>}
    <ul className="direct-trip-rows">
      {snapshot.budget.map(row => <li key={'manual-' + row.id} className={manage ? "direct-trip-row" : "direct-trip-row direct-trip-budget-result"}>
        <div className="direct-trip-row-name">
          <strong>{row.title}</strong>
          <span className="direct-trip-subtitle">{copy.categories[row.category]} · {presentAmount(Number(row.amount), row.currency, language)}</span>
        </div>
        {manage && <button type="button" className="direct-trip-budget-edit" aria-label={copy.editBudget + ': ' + row.title}
          disabled={busy} onClick={() => open({ id: row.id, title: row.title, category: row.category, amount: String(row.amount), currency: row.currency })}>{copy.editBudget}</button>}
      </li>)}
      {arrangements.map(row => <li key={'arrangement-' + row.id}
        className="direct-trip-row direct-trip-budget-result direct-trip-arrangement-estimate">
        <div className="direct-trip-row-name">
          <strong>{row.title}</strong>
          <span className="direct-trip-subtitle">{copy.arrangement} · {row.currency
            ? presentAmount(row.amount, row.currency, language)
            : <>{new Intl.NumberFormat(getLanguageMeta(language).intlLocale, { maximumFractionDigits: 2 }).format(row.amount)} · {copy.missingCurrency}</>}</span>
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
  return <div className={'direct-trip-lists' + (props.section ? ' direct-trip-single' : '')}>
    {props.section !== 'budget' && <Checklist {...props} copy={copy} language={language} />}
    {props.section !== 'checklist' && <Budget {...props} copy={copy} language={language} />}
  </div>
}

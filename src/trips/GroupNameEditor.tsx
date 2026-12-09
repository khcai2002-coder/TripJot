import { useId, useRef, useState, type FormEvent } from 'react'
import { useT, type Language } from '../i18n/Language'
import './group-name-editor.css'

const copy: Record<Language, { edit: string; save: string; cancel: string; error: string }> = {
  zh: { edit: '修改小组名称', save: '保存', cancel: '取消', error: '未能更改小组名称，请稍后重试。' },
  'zh-TW': { edit: '修改小組名稱', save: '儲存', cancel: '取消', error: '未能更改小組名稱，請稍後重試。' },
  en: { edit: 'Rename group', save: 'Save', cancel: 'Cancel', error: 'Could not rename the group. Try again.' },
  ja: { edit: 'グループ名を変更', save: '保存', cancel: 'キャンセル', error: 'グループ名を変更できませんでした。もう一度お試しください。' },
  ko: { edit: '그룹 이름 변경', save: '저장', cancel: '취소', error: '그룹 이름을 변경하지 못했습니다. 다시 시도해 주세요.' },
  ms: { edit: 'Tukar nama kumpulan', save: 'Simpan', cancel: 'Batal', error: 'Tidak dapat menukar nama kumpulan. Cuba lagi.' },
}

export function GroupNameEditor({ title, save }: { title: string; save: (name: string) => Promise<void> }) {
  const { t, language } = useT()
  const l = copy[language]
  const heading = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const working = useRef(false)
  const [draft, setDraft] = useState(title)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = draft.trim()
    if (working.current || !value || value === title || value.length > 100) return
    working.current = true
    setPending(true)
    setError(false)
    try {
      await save(value)
      dialog.current?.close()
    } catch {
      setError(true)
    } finally { working.current = false; setPending(false) }
  }

  return <>
    <h1 className="page-title"><span><button ref={trigger} className="group-name-trigger" type="button" aria-haspopup="dialog" title={l.edit} onClick={() => {
      setDraft(title)
      setError(false)
      dialog.current?.showModal()
    }}>{title}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 19 1-4L16 5l3 3L9 18l-4 1Zm9-12 3 3" /></svg>
    </button></span></h1>
    <dialog className="group-name-editor" ref={dialog} aria-labelledby={heading}
      onCancel={event => { if (working.current) event.preventDefault() }}
      onClose={() => trigger.current?.focus()}>
      <form onSubmit={event => void submit(event)}>
        <h2 id={heading}>{l.edit}</h2>
        <label>{t('groupTitle')}<input autoFocus value={draft} onChange={event => setDraft(event.target.value)}
          required maxLength={100} disabled={pending} /></label>
        {error && <p role="alert">{l.error}</p>}
        <div className="group-name-buttons">
          <button className="pill" type="button" disabled={pending} onClick={() => dialog.current?.close()}>{l.cancel}</button>
          <button className="pill" type="submit" disabled={pending || !draft.trim() || title === draft.trim()}>{l.save}</button>
        </div>
      </form>
    </dialog>
  </>
}

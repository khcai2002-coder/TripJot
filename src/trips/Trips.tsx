import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Card, PageTitle, PillButton } from '../components/Shell'
import { useT } from '../i18n/Language'
import type { MessageKey } from '../i18n/zh'
import { DateRange, useDateRange } from './DateRange'
import { addProposal, castVote, choices, createGroup, isConfigured, joinGroup, listGroups, loadTrip, tallyVotes, type Group } from './api'

function useRemote<T>(load: () => Promise<T>) {
  const [response, setResponse] = useState<{ revision: number; result: { data: T } | { error: true } }>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    load().then(
      (data) => { if (active) setResponse({ revision, result: { data } }) },
      () => { if (active) setResponse({ revision, result: { error: true } }) },
    )
    return () => { active = false }
  }, [load, revision])
  return {
    result: response?.result,
    refreshing: response !== undefined && response.revision !== revision,
    refresh: () => setRevision((current) => current + 1),
  }
}

function useAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<MessageKey>()
  const running = useRef(false)
  async function run(action: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setPending(true)
    setError(undefined)
    try {
      await action()
    } catch {
      setError('tripError')
    } finally {
      running.current = false
      setPending(false)
    }
  }
  return { pending, error, setError, run }
}

function Status({ message, error = false }: { message: MessageKey; error?: boolean }) {
  const { t } = useT()
  return <p role={error ? 'alert' : 'status'}>{t(message)}</p>
}

function LoadError({ retry }: { retry: () => void }) {
  const { t } = useT()
  return <><Status message="tripError" error /><PillButton onClick={retry}>{t('tryAgain')}</PillButton></>
}

function Field({ label, name, max, required, multiline }: {
  label: MessageKey; name: string; max: number; required?: boolean; multiline?: boolean
}) {
  const { t } = useT()
  const props = { name, maxLength: max, required }
  return <label>{t(label)}{multiline ? <textarea {...props} rows={3} /> : <input {...props} />}</label>
}

function Submit({ label, pending = false }: { label: MessageKey; pending?: boolean }) {
  const { t } = useT()
  return <button className="pill pill-button" type="submit" disabled={pending}>{t(pending ? 'loading' : label)}</button>
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form = new FormData(event.currentTarget)
  return (key: string) => String(form.get(key) ?? '').trim()
}

export function TripHome() {
  const { t } = useT()
  return <Card className="trip-panel">
    <h2>{t('groups')}</h2>
    {isConfigured() ? <GroupSetup /> : <Status message="setupNeeded" />}
  </Card>
}

function GroupSetup() {
  const { t } = useT()
  const navigate = useNavigate()
  const { result, refresh } = useRemote(listGroups)
  const action = useAction()
  const dateRange = useDateRange()

  function create(event: FormEvent<HTMLFormElement>) {
    const value = formValues(event)
    void action.run(async () => {
      if (!value('title')) return action.setError('invalidGroupTitle')
      if (!value('name')) return action.setError('invalidName')
      const dates = dateRange.read(value)
      if (dates === null) return
      const id = await createGroup(value('title'), dates, value('name'))
      navigate('/groups/' + id)
    })
  }

  return <>
    {!result && <Status message="loading" />}
    {result && 'error' in result && <LoadError retry={refresh} />}
    {result && 'data' in result && (result.data.length ? <ul>
      {result.data.map((group) => <li key={group.id}><Link to={'/groups/' + group.id}>{group.title}</Link></li>)}
    </ul> : <p>{t('noGroups')}</p>)}
    <form onSubmit={create} aria-label={t('createGroup')}>
      <Field label="groupTitle" name="title" max={100} required />
      <DateRange label="groupDates" errors={dateRange.errors} onEdit={dateRange.onEdit} />
      <Field label="displayName" name="name" max={50} required />
      {action.error && <Status message={action.error} error />}
      <Submit label="createGroup" pending={action.pending} />
    </form>
    <form onSubmit={(event) => {
      const value = formValues(event)
      if (value('code')) navigate('/join/' + encodeURIComponent(value('code')))
    }} aria-label={t('joinGroup')}>
      <Field label="inviteCode" name="code" max={32} required />
      <Submit label="joinGroup" />
    </form>
  </>
}

export function JoinPage() {
  const { code = '' } = useParams()
  const { t } = useT()
  return <>
    <PageTitle>{t('joinGroup')}</PageTitle>
    <Card className="trip-panel">
      {isConfigured() ? <JoinForm key={code} code={code} /> : <Status message="setupNeeded" />}
    </Card>
  </>
}

function JoinForm({ code }: { code: string }) {
  const { t } = useT()
  const navigate = useNavigate()
  const action = useAction()
  const nameInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [duplicate, setDuplicate] = useState<{ memberId: string; displayName: string }>()
  const validCode = /^[a-f0-9]{32}$/i.test(code)

  function join(reclaimId?: string) {
    // An invite and the display name can transfer the member to this session.
    void action.run(async () => {
      const result = await joinGroup(code, name, reclaimId)
      switch (result.status) {
        case 'joined':
          navigate('/groups/' + result.groupId, { replace: true })
          break
        case 'duplicate':
          setDuplicate(result)
          break
        case 'invalid_invite':
          action.setError('invalidInvite')
          break
        case 'invalid_name':
          action.setError('invalidName')
          break
        case 'reclaim_unavailable':
          setDuplicate(undefined)
          action.setError('reclaimUnavailable')
          break
      }
    })
  }

  if (!validCode) return <Status message="invalidInvite" error />
  return <form onSubmit={(event) => {
    event.preventDefault()
    if (!duplicate) join()
  }}>
    <label>
      {t('displayName')}
      <input ref={nameInput} maxLength={50} required value={name} readOnly={action.pending}
        onChange={(event) => {
          setName(event.target.value)
          setDuplicate(undefined)
          action.setError(undefined)
        }} />
    </label>
    {duplicate ? <>
      <Status message="duplicateName" />
      <div className="trip-actions">
        <PillButton disabled={action.pending} onClick={() => {
          setDuplicate(undefined)
          action.setError(undefined)
          nameInput.current?.focus()
          nameInput.current?.select()
        }}>{t('chooseName')}</PillButton>
        <PillButton disabled={action.pending} onClick={() => join(duplicate.memberId)}>
          {t('reclaimName').replace('{name}', () => duplicate.displayName)}
        </PillButton>
      </div>
    </> : <Submit label="joinGroup" pending={action.pending} />}
    {action.error && <Status message={action.error} error />}
  </form>
}

export function GroupPage() {
  const { id = '' } = useParams()
  return isConfigured() ? <GroupRoute key={id} id={id} /> : <Card className="trip-panel"><Status message="setupNeeded" /></Card>
}

function GroupRoute({ id }: { id: string }) {
  const { t } = useT()
  const [load] = useState(() => () => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) ? loadTrip(id) : Promise.resolve(null))
  const { result, refresh, refreshing } = useRemote(load)
  const voteAction = useAction()
  const voteDisabled = voteAction.pending || refreshing
  if (!result) return <Card className="trip-panel"><Status message="loading" /></Card>
  if ('error' in result) return <Card className="trip-panel"><LoadError retry={refresh} /></Card>
  if (!result.data) return <Card className="trip-panel"><Status message="unavailableGroup" /></Card>

  const { group, members, memberId, proposals, votes } = result.data
  return <>
    <PageTitle>{group.title}</PageTitle>
    <InviteCard group={group} />
    <Card className="trip-panel">
      <h2>{t('members')}</h2>
      <ul>{members.map((member) => <li key={member.id}>{member.display_name}</li>)}</ul>
      <PillButton disabled={voteDisabled} onClick={refresh}>{t('refresh')}</PillButton>
      {refreshing && <Status message="refreshing" />}
    </Card>
    <ProposalForm groupId={id} memberId={memberId} refresh={refresh} refreshing={refreshing} />
    <h2>{t('home')}</h2>
    {voteAction.pending && <Status message="savingVote" />}
    {voteAction.error && <Status message={voteAction.error} error />}
    {!proposals.length && <Card className="trip-panel"><p>{t('homeEmpty')}</p></Card>}
    {proposals.map((proposal) => <Card key={proposal.id} className="trip-panel">
      <h3>{proposal.destination}</h3>
      {proposal.rough_dates && <p>{proposal.rough_dates}</p>}
      {proposal.budget_estimate && <p>{t('estimate')} · {proposal.budget_estimate}</p>}
      {proposal.note && <p className="trip-note">{proposal.note}</p>}
      <VoteButtons disabled={voteDisabled} onVote={(choice) => {
        if (voteDisabled) return
        void voteAction.run(async () => {
          await castVote(id, proposal.id, choice)
          refresh()
        })
      }}
        tally={tallyVotes(votes, proposal.id)}
        selected={votes.find((vote) => vote.proposal_id === proposal.id && vote.member_id === memberId)?.choice} />
    </Card>)}
  </>
}

function InviteCard({ group }: { group: Group }) {
  const { t } = useT()
  const [feedback, setFeedback] = useState<MessageKey>()
  const url = new URL(window.location.href)
  url.hash = '/join/' + group.invite_code
  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href)
      setFeedback('copied')
    } catch {
      setFeedback('copyFailed')
    }
  }
  return <Card className="trip-panel">
    {group.dates && <p>{group.dates}</p>}
    <p>{t('inviteCode')}: <code>{group.invite_code}</code></p>
    <label>{t('inviteLink')}<input value={url.href} readOnly onFocus={(event) => event.target.select()} /></label>
    <PillButton onClick={copy}>{t('copyInvite')}</PillButton>
    {feedback && <Status message={feedback} />}
  </Card>
}

function ProposalForm({ groupId, memberId, refresh, refreshing }: {
  groupId: string; memberId: string; refresh: () => void; refreshing: boolean
}) {
  const { t } = useT()
  const action = useAction()
  const dateRange = useDateRange()
  return <Card className="trip-panel">
    <h2>{t('addProposal')}</h2>
    <form onSubmit={(event) => {
      const form = event.currentTarget
      const value = formValues(event)
      if (refreshing) return
      void action.run(async () => {
        if (!value('destination')) return action.setError('invalidDestination')
        const dates = dateRange.read(value)
        if (dates === null) return
        await addProposal(groupId, memberId, {
          destination: value('destination'), rough_dates: dates,
          budget_estimate: value('budget'), note: value('note'),
        })
        form.reset()
        dateRange.reset()
        refresh()
      })
    }}>
      <Field label="destination" name="destination" max={100} required />
      <DateRange label="roughDates" errors={dateRange.errors} onEdit={dateRange.onEdit} />
      <Field label="budgetEstimate" name="budget" max={100} />
      <Field label="proposalNote" name="note" max={1000} multiline />
      {action.error && <Status message={action.error} error />}
      <Submit label="addProposal" pending={action.pending || refreshing} />
    </form>
  </Card>
}

function VoteButtons({ disabled, onVote, tally, selected }: {
  disabled: boolean
  onVote: (choice: (typeof choices)[number]) => void
  tally: ReturnType<typeof tallyVotes>
  selected?: (typeof choices)[number]
}) {
  const { t } = useT()
  return <div className="trip-actions">
    {choices.map((choice) => <PillButton key={choice} disabled={disabled} aria-pressed={choice === selected}
      onClick={() => onVote(choice)}>{t(choice)} · {tally[choice]}</PillButton>)}
  </div>
}

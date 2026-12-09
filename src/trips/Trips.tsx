import { addArrangementWithPhotos } from './photos/arrangementPhotos'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { AuthPanel } from '../components/AuthPanel'
import { Card, PageTitle, PillButton } from '../components/Shell'
import { useT } from '../i18n/Language'
import type { MessageKey } from '../i18n/zh'
import { DateRange, useDateRange } from './DateRange'
import { addProposal, castVote, choices, confirmTrip, createGroup, isConfigured, joinGroup, listGroups, loadTrip, performDiscussionAction, renameGroup, reopenTrip, tallyVotes, type Group } from './api'

import { CountryPicker } from './CountryPicker'
import { countryName } from './countries'
import { GroupNameEditor } from './GroupNameEditor'
import { Itinerary } from './Itinerary'
import { localDate } from './dates'
import { useArchiveBack, useHistoryTab } from './historyNavigation'
import type { DiscussionAction } from './phase4'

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
    refresh: useCallback(() => setRevision((current) => current + 1), []),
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

function AuthGate({ children }: { children: React.ReactNode }) {
  const { authReady, user } = useAuth()
  if (!authReady) return <Status message="loading" />
  if (!user) return <AuthPanel />
  return <>{children}</>
}

function Field({ label, name, max, required, multiline, defaultValue }: {
  label: MessageKey; name: string; max: number; required?: boolean; multiline?: boolean; defaultValue?: string
}) {
  const { t } = useT()
  const props = { name, maxLength: max, required, defaultValue }
  return <label>{t(label)}{multiline ? <textarea {...props} rows={3} /> : <input {...props} />}</label>
}

function Submit({ label, pending = false, disabled = false }: { label: MessageKey; pending?: boolean; disabled?: boolean }) {
  const { t } = useT()
  return <button className="pill pill-button" type="submit" disabled={pending || disabled}>{t(pending ? 'loading' : label)}</button>
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form = new FormData(event.currentTarget)
  return (key: string) => String(form.get(key) ?? '').trim()
}

export function TripHome() {
  const { t } = useT()
  const configured = isConfigured()
  return <>
    <PageTitle>{t('createGroup')}</PageTitle>
    <Card className="trip-panel">
      {configured ? <AuthGate><GroupSetup configured={configured} /></AuthGate> : <GroupSetup configured={false} />}
      <div className="home-links">
        <Link className="text-link" to="/groups">{t('myGroups')}</Link>
        <Link className="text-link" to="/demo">{t('demoLink')}</Link>
      </div>
      <div className="legal-links">
        <a className="legal-link" href="/privacy.html">{t('privacyPolicy')}</a>
        <span aria-hidden="true">·</span>
        <a className="legal-link" href="/terms.html">{t('termsOfService')}</a>
      </div>
    </Card>
  </>
}

function BackHomeLink() {
  const { t } = useT()
  return (
    <Link className="pill page-back-link" to="/">
      <svg className="back-arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M19 12H5M12 19l-7-7 7-7" />
      </svg>
      <span>{t('backHome')}</span>
    </Link>
  )
}

export function GroupsPage() {
  const { t } = useT()
  return <>
    <BackHomeLink />
    <PageTitle>{t('myGroups')}</PageTitle>
    <Card className="trip-panel">
      {isConfigured() ? <AuthGate><GroupsList /></AuthGate> : <Status message="setupNeeded" />}
    </Card>
  </>
}

function GroupsList() {
  const { t } = useT()
  const { result, refresh } = useRemote(listGroups)
  if (!result) return <Status message="loading" />
  if ('error' in result) return <LoadError retry={refresh} />
  return result.data.length ? <ul>{result.data.map(group => <li key={group.id}>
    <Link className="text-link" to={'/groups/' + group.id}>{group.title}</Link>
  </li>)}</ul> : <p>{t('noGroups')}</p>
}

function GroupSetup({ configured }: { configured: boolean }) {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const action = useAction()

  function create(event: FormEvent<HTMLFormElement>) {
    const value = formValues(event)
    if (!configured) return
    void action.run(async () => {
      if (!value('title')) return action.setError('invalidGroupTitle')
      if (!value('name')) return action.setError('invalidName')
      const id = await createGroup(value('title'), value('name'))
      navigate('/groups/' + id)
    })
  }

  return <>
    {!configured && <Status message="setupNeeded" />}
    <form onSubmit={create} aria-label={t('createGroup')}>
      <Field label="groupTitle" name="title" max={100} required />
      <Field label="displayName" name="name" max={50} required defaultValue={user?.displayName ?? ''} />
      {action.error && <Status message={action.error} error />}
      <Submit label="createGroup" pending={action.pending} disabled={!configured} />
    </form>
  </>
}

export function JoinPage() {
  const { code = '' } = useParams()
  const { t } = useT()
  return <>
    <BackHomeLink />
    <PageTitle>{t('joinGroup')}</PageTitle>
    <Card className="trip-panel">
      {isConfigured() ? <AuthGate><JoinForm key={code} code={code} /></AuthGate> : <Status message="setupNeeded" />}
    </Card>
  </>
}

function JoinForm({ code }: { code: string }) {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const action = useAction()
  const nameInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(user?.displayName ?? '')
  const [duplicate, setDuplicate] = useState<{ memberId: string; displayName: string }>()
  const validCode = /^[a-f0-9]{32}$/i.test(code)

  function join(reclaimId?: string) {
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

export function GroupPage({ archive = false }: { archive?: boolean }) {
  const { id = '' } = useParams()
  if (!isConfigured()) return <>{!archive && <BackHomeLink />}<Card className="trip-panel"><Status message="setupNeeded" /></Card></>
  return (
    <>
      {!archive && <BackHomeLink />}
      <AuthGate>
        <GroupRoute key={id + (archive ? ':past' : '')} id={id} archive={archive} />
      </AuthGate>
    </>
  )
}

function GroupRoute({ id, archive }: { id: string; archive: boolean }) {
  const groupPath = '/groups/' + id
  const archiveBack = useArchiveBack(groupPath)
  const historyTab = useHistoryTab()
  const { t, locale } = useT()
  const [load] = useState(() => () => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) ? loadTrip(id) : Promise.resolve(null))
  const { result, refresh, refreshing } = useRemote(load)
  const voteAction = useAction()
  const tripAction = useAction()
  const discussionRunning = useRef(false)
  const [discussionError, setDiscussionError] = useState<MessageKey>()
  const [proposalToConfirm, setProposalToConfirm] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const dialogTitle = useId()
  const dialogDescription = useId()
  const voteDisabled = voteAction.pending || refreshing || tripAction.pending
  useEffect(() => {
    if (proposalToConfirm) dialog.current?.showModal()
  }, [proposalToConfirm])
  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])
  if (!result) return <Card className="trip-panel"><Status message="loading" /></Card>
  if ('error' in result) return <Card className="trip-panel"><LoadError retry={refresh} /></Card>
  if (!result.data) return <Card className="trip-panel"><Status message="unavailableGroup" /></Card>

  const { group, members, memberId, proposals, votes, items, discussion } = result.data
  const creator = group.creator_member_id === memberId
  const notebookReady = group.status !== 'confirmed' || !discussion || discussion.reminders !== undefined
  const saveName = creator && !archive && notebookReady ? async (name: string) => {
    await renameGroup(id, name)
    refresh()
  } : undefined
  if (archive && group.status !== 'confirmed') return <Navigate to={groupPath} replace />
  if (group.status === 'confirmed') {
    const plan = proposals.find(proposal => proposal.id === group.confirmed_proposal_id)
    if (!plan?.country_code || !plan.start_date || !plan.end_date || !group.confirmed_at) {
      return <Card className="trip-panel"><LoadError retry={refresh} /></Card>
    }
    if (archive && plan.end_date >= localDate()) return <Navigate to={groupPath} replace />
    async function perform(action: DiscussionAction) {
      if (discussionRunning.current) return false
      discussionRunning.current = true
      setDiscussionError(undefined)
      try {
        const saved = action.kind === 'add' && action.files?.length
          ? (await addArrangementWithPhotos(id, memberId, action.entry, action.files), true)
          : await performDiscussionAction(id, action)
        if (!saved) setDiscussionError('phaseVoteClosed')
        refresh()
        return saved
      } catch {
        setDiscussionError('tripError')
        refresh()
        return false
      } finally {
        discussionRunning.current = false
      }
    }
    return <Itinerary key={plan.id} historyTab={historyTab} archiveBack={archive ? archiveBack : undefined} title={group.title} country={plan.country_code}
      start={plan.start_date} end={plan.end_date} confirmed={group.confirmed_at} items={items}
      discussion={discussion ? { snapshot: discussion, perform } : undefined}
      photoGroup={{ groupId: id, memberId, creatorMemberId: group.creator_member_id, members }}
      saveName={saveName}
      onReopen={creator && !archive ? () => void tripAction.run(async () => {
        await reopenTrip(id)
        refresh()
      }) : undefined}
      reopenDisabled={voteDisabled}
      actions={(tripAction.error || discussionError) && <div className="itinerary-actions">
        {tripAction.error && <Status message={tripAction.error} error />}
        {discussionError && <Status message={discussionError} error />}
      </div>} />
  }
  return <>
    {saveName ? <GroupNameEditor title={group.title} save={saveName} /> : <PageTitle>{group.title}</PageTitle>}
    {group.creator_member_id === null && <Card className="trip-panel">
      <Status message="missingCreator" />
    </Card>}
    <InviteCard group={group} />
    <Card className="trip-panel">
      <h2>{t('members')}</h2>
      <ul>{members.map((member) => <li key={member.id}>{member.display_name}</li>)}</ul>
      <PillButton disabled={voteDisabled} onClick={refresh}>{t('refresh')}</PillButton>
      {refreshing && <Status message="refreshing" />}
    </Card>
    <ProposalForm groupId={id} memberId={memberId} refresh={refresh} refreshing={refreshing} />
    <h2>{t('home')}</h2>
    {tripAction.error && <Status message={tripAction.error} error />}
    <dialog ref={dialog} aria-labelledby={dialogTitle} aria-describedby={dialogDescription}
      onClose={() => setProposalToConfirm(undefined)}>
      <h2 id={dialogTitle}>{t('confirmTrip')}</h2>
      <p id={dialogDescription}>{t('confirmPrompt')}</p>
      <div className="trip-actions">
        <PillButton autoFocus onClick={() => dialog.current?.close()}>{t('cancel')}</PillButton>
        <PillButton disabled={voteDisabled} onClick={() => {
          if (!proposalToConfirm) return
          dialog.current?.close()
          void tripAction.run(async () => {
            await confirmTrip(id, proposalToConfirm)
            refresh()
          })
        }}>{t('confirmTrip')}</PillButton>
      </div>
    </dialog>
    {voteAction.pending && <Status message="savingVote" />}
    {voteAction.error && <Status message={voteAction.error} error />}
    {!proposals.length && <Card className="trip-panel"><p>{t('homeEmpty')}</p></Card>}
    {proposals.map((proposal) => <Card key={proposal.id} className="trip-panel">
      <h3>{[proposal.country_code && countryName(proposal.country_code, locale), proposal.destination].filter(Boolean).join(' · ')}</h3>
      {proposal.start_date && proposal.end_date ? <p><time dateTime={proposal.start_date}>{proposal.start_date}</time>
        {' – '}<time dateTime={proposal.end_date}>{proposal.end_date}</time></p>
        : proposal.rough_dates && <p>{proposal.rough_dates}</p>}
      {proposal.budget_estimate && <p>{t('estimate')} · {proposal.budget_estimate}</p>}
      {proposal.note && <p className="trip-note">{proposal.note}</p>}
      <div className="proposal-actions"><VoteButtons disabled={voteDisabled} onVote={(choice) => {
        if (voteDisabled) return
        void voteAction.run(async () => {
          await castVote(id, proposal.id, choice)
          refresh()
        })
      }}
        tally={tallyVotes(votes, proposal.id)}
        selected={votes.find((vote) => vote.proposal_id === proposal.id && vote.member_id === memberId)?.choice} />
        {creator && <PillButton disabled={voteDisabled || !proposal.country_code || !proposal.start_date || !proposal.end_date}
          onClick={() => setProposalToConfirm(proposal.id)}>{t('confirmTrip')}</PillButton>}
      </div>
      {creator && (!proposal.country_code || !proposal.start_date || !proposal.end_date) && <p>{t('legacyProposal')}</p>}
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
  const [country, setCountry] = useState('')
  const countryInput = useRef<HTMLInputElement>(null)
  const [formVersion, setFormVersion] = useState(0)
  return <Card className="trip-panel">
    <h2>{t('addProposal')}</h2>
    <form onSubmit={(event) => {
      const form = event.currentTarget
      const value = formValues(event)
      if (refreshing) return
      void action.run(async () => {
        if (!country) {
          action.setError('countryRequired')
          countryInput.current?.focus()
          return
        }
        const dates = dateRange.read(value)
        if (dates === null) return
        await addProposal(groupId, memberId, {
          destination: value('destination'), country_code: country, ...dates,
          budget_estimate: value('budget'), note: value('note'),
        })
        form.reset()
        setCountry('')
        setFormVersion(current => current + 1)
        dateRange.reset()
        refresh()
      })
    }}>
      <CountryPicker key={formVersion} value={country} inputRef={countryInput}
        invalid={action.error === 'countryRequired'} onChange={code => {
          setCountry(code)
          if (code && action.error === 'countryRequired') action.setError(undefined)
        }} />
      <Field label="destination" name="destination" max={100} />
      <DateRange label="tripDates" errors={dateRange.errors} onEdit={dateRange.onEdit} />
      <Field label="budgetEstimate" name="budget" max={100} />
      <Field label="proposalNote" name="note" max={1000} multiline />
      {action.error && action.error !== 'countryRequired' && <Status message={action.error} error />}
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

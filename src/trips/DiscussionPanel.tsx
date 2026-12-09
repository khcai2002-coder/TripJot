import { ORIGINAL_PHOTO_ACCEPT } from './photos/originalPhoto'
import { ArrangementPhotoStack } from './photos/ArrangementPhotoStack'
import { MAX_ARRANGEMENT_PHOTOS, type ArrangementPhoto } from './photos/arrangementPhotos'
import { ArrangementNote } from './ArrangementNote'
import { PlaceBinding } from './PlaceBinding'
import type { Coordinates } from './map4b'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useT, type Language } from '../i18n/Language'
import { formatDayLabel } from '../i18n/locale'
import { dayTabs, isIsoDate } from './dates'
import type { DiscussionAction, DiscussionSnapshot } from './phase4'
import { DirectTripLists } from './DirectTripLists'
import './discussion.css'

const choices = ['adopt', 'reject'] as const
type Proposal = DiscussionSnapshot['proposals'][number]
type Perform = (action: DiscussionAction) => Promise<boolean>
type TripDay = ReturnType<typeof dayTabs>[number]

const copy: Record<Language, {
  heading: string; notebook: string; newArrangement: string; closeSheet: string
  shortTabs: { open: string; closed: string; checklist: string; budget: string }
  extra: string; arrangement: string; open: string; closed: string
  noOpen: string; noClosed: string; place: string; placeHint: string; required: string; missingDay: string
  photos: string; photoHint: string; tooManyPhotos: string; removePhoto: string
  saving: string; title: string; description: string; day: string; time: string
  estimate: string; currency: string; voteCheck: string; publish: string
  direct: string; addedDirect: string; posted: string; error: string; blankTitle: string
  badPrice: string; endsIn: string; awaiting: string; adopted: string
  rejected: string; voters: string; noVoters: string; author: string
  unknown: string; comments: string; writeComment: string; postComment: string
  deleteComment: string; noComments: string; unassigned: string; rule: string
  typeNames: { stay: string; transport: string; see: string; eat: string; book: string; place: string; timeline: string; budget_note: string }
  decision: { adopt: string; reject: string }
  cancel: string; cancelAsk: string; cancelYes: string; cancelNo: string
}> = {
  zh: {
    heading: '讨论', notebook: '旅行讨论笔记本', newArrangement: '新增安排', closeSheet: '关闭',
    shortTabs: { open: '投票中', closed: '已结束', checklist: '待办', budget: '预算' }, extra: '时间、地点、费用和图片（选填）', arrangement: '新增安排', open: '投票中的提议', closed: '已结束的提议',
    noOpen: '目前没有投票中的提议。', noClosed: '还没有已结束的提议。', place: '地点', placeHint: '搜索地名，或直接保留输入的名称', required: '日期和标题必填，其余选填。', missingDay: '请选择行程日期。',
    photos: '图片（选填）', photoHint: '最多 5 张 JPG、PNG、WebP 或 GIF，每张最多 20 MB。仅本组可见，原图可能含拍摄位置。', tooManyPhotos: '每项安排最多添加 5 张照片。', removePhoto: '移除 ',
    saving: '正在保存…', title: '标题', description: '说明', day: '行程日期', time: '时间',
    estimate: '预计费用', currency: '货币代码', voteCheck: '发起投票', publish: '送交投票',
    direct: '直接加入', addedDirect: '已加入时间线，无需投票。', posted: '提议已发布。', error: '未能保存，请重试。', blankTitle: '请输入标题。',
    badPrice: '金额须为有效数字；如填写货币代码，请用三个英文字母。',
    endsIn: '投票剩余时间', awaiting: '投票已结束，正在等待结果。', adopted: '已采纳',
    rejected: '未采纳', voters: '投票详情', noVoters: '暂时没有投票', author: '提出者',
    unknown: '已离开成员', comments: '评论', writeComment: '写评论', postComment: '发送评论',
    deleteComment: '删除评论', noComments: '还没有评论。', unassigned: '未指定日期',
    rule: '投票限时 24 小时。是否采纳以全体成员人数计算，包括未投票者。',
    typeNames: { stay: '住宿', transport: '交通', see: '景点', eat: '美食', book: '提前预订', place: '地点', timeline: '时间线', budget_note: '预算备注' },
    decision: { adopt: '采纳', reject: '不采纳' },
    cancel: '取消提议', cancelAsk: '确定取消这个提议吗？投票、评论和图片会一起删除。', cancelYes: '确定取消', cancelNo: '保留',
  },
  'zh-TW': {
    heading: '討論', notebook: '旅行討論筆記本', newArrangement: '新增安排', closeSheet: '關閉',
    shortTabs: { open: '投票中', closed: '已結束', checklist: '待辦', budget: '預算' }, extra: '時間、地點、費用和圖片（選填）', arrangement: '新增安排', open: '投票中的提議', closed: '已結束的提議',
    noOpen: '目前沒有投票中的提議。', noClosed: '還沒有已結束的提議。', place: '地點', placeHint: '搜尋地名，或直接保留輸入的名稱', required: '日期和標題必填，其餘選填。', missingDay: '請選擇行程日期。',
    photos: '圖片（選填）', photoHint: '最多 5 張 JPG、PNG、WebP 或 GIF，每張最多 20 MB。僅本組可見，原圖可能含拍攝位置。', tooManyPhotos: '每項安排最多新增 5 張照片。', removePhoto: '移除 ',
    saving: '正在儲存…', title: '標題', description: '說明', day: '行程日期', time: '時間',
    estimate: '預計費用', currency: '貨幣代碼', voteCheck: '發起投票', publish: '送交投票',
    direct: '直接加入', addedDirect: '已加入時間軸，無需投票。', posted: '提議已發布。', error: '未能儲存，請重試。', blankTitle: '請輸入標題。',
    badPrice: '金額須為有效數字；如填寫貨幣代碼，請用三個英文字母。',
    endsIn: '投票剩餘時間', awaiting: '投票已結束，正在等待結果。', adopted: '已採納',
    rejected: '未採納', voters: '投票詳情', noVoters: '暫時沒有投票', author: '提出者',
    unknown: '已離開成員', comments: '留言', writeComment: '寫留言', postComment: '送出留言',
    deleteComment: '刪除留言', noComments: '還沒有留言。', unassigned: '未指定日期',
    rule: '投票限時 24 小時。是否採納以全體成員人數計算，包含未投票者。',
    typeNames: { stay: '住宿', transport: '交通', see: '景點', eat: '美食', book: '提前預訂', place: '地點', timeline: '時間軸', budget_note: '預算備註' },
    decision: { adopt: '採納', reject: '不採納' },
    cancel: '取消提議', cancelAsk: '確定取消這個提議嗎？投票、留言和圖片會一起刪除。', cancelYes: '確定取消', cancelNo: '保留',
  },
  en: {
    heading: 'Discussion', notebook: 'Trip discussion notebook', newArrangement: 'Add arrangement', closeSheet: 'Close',
    shortTabs: { open: 'Voting', closed: 'Closed', checklist: 'To-dos', budget: 'Budget' }, extra: 'Time, place, cost and photos (optional)', arrangement: 'Add arrangement', open: 'Open proposals', closed: 'Closed proposals',
    noOpen: 'There are no open proposals.', noClosed: 'There are no closed proposals yet.', place: 'Place', placeHint: 'Search by name, or keep what you type', required: 'Only the trip day and title are required.', missingDay: 'Choose a trip day.',
    photos: 'Photos (optional)', photoHint: 'Up to 5 JPG, PNG, WebP or GIF files, 20 MB each. Only this group can view them. Originals may contain location data.', tooManyPhotos: 'Choose up to 5 photos per arrangement.', removePhoto: 'Remove ',
    saving: 'Saving…', title: 'Title', description: 'Details', day: 'Trip day', time: 'Time',
    estimate: 'Estimated cost', currency: 'Currency code', voteCheck: 'Start a vote', publish: 'Submit for voting',
    direct: 'Add directly', addedDirect: 'Added to the timeline without a vote.', posted: 'Proposal posted.', error: 'Could not save. Try again.', blankTitle: 'Enter a title.',
    badPrice: 'Use a valid amount and, if entered, a three-letter currency code.',
    endsIn: 'Voting time left', awaiting: 'Voting ended; awaiting the result.', adopted: 'Adopted',
    rejected: 'Not adopted', voters: 'Who voted', noVoters: 'No votes yet', author: 'Proposed by',
    unknown: 'Former member', comments: 'Comments', writeComment: 'Write a comment', postComment: 'Post comment',
    deleteComment: 'Delete comment', noComments: 'No comments yet.', unassigned: 'No day selected',
    rule: 'Voting runs for 24 hours. Decisions count everyone in the group, including members who have not voted.',
    typeNames: { stay: 'Stay', transport: 'Transport', see: 'See', eat: 'Eat', book: 'Book ahead', place: 'Place', timeline: 'Timeline', budget_note: 'Budget note' },
    decision: { adopt: 'Adopt', reject: 'Do not adopt' },
    cancel: 'Cancel proposal', cancelAsk: 'Cancel this proposal? Its votes, comments and photos will be deleted.', cancelYes: 'Yes, cancel it', cancelNo: 'Keep it',
  },
  ja: {
    heading: '相談', notebook: '旅行相談ノート', newArrangement: '予定を追加', closeSheet: '閉じる',
    shortTabs: { open: '投票中', closed: '終了', checklist: '持ち物', budget: '予算' }, extra: '時間・場所・費用・写真（任意）', arrangement: '予定を追加', open: '投票中の提案', closed: '終了した提案',
    noOpen: '投票中の提案はありません。', noClosed: '終了した提案はまだありません。', place: '場所', placeHint: '場所を検索するか、入力したままにできます', required: '日程とタイトルのみ必須です。', missingDay: '旅行の日程を選択してください。',
    photos: '写真（任意）', photoHint: 'JPG・PNG・WebP・GIF を最大 5 枚（各 20 MB まで）。グループ内のみ公開。元データに位置情報が含まれる場合があります。', tooManyPhotos: '1 つの予定につき写真は 5 枚までです。', removePhoto: '削除 ',
    saving: '保存中…', title: 'タイトル', description: 'メモ', day: '日程', time: '時間',
    estimate: '予想費用', currency: '通貨コード', voteCheck: '投票にかける', publish: '投票に出す',
    direct: 'そのまま追加', addedDirect: '投票なしでタイムラインに追加しました。', posted: '提案を投稿しました。', error: '保存できませんでした。もう一度お試しください。', blankTitle: 'タイトルを入力してください。',
    badPrice: '有効な金額を入力してください。通貨コードは半角英字 3 文字です。',
    endsIn: '投票残り時間', awaiting: '投票は終了し、集計待ちです。', adopted: '採用',
    rejected: '不採用', voters: '投票メンバー', noVoters: 'まだ投票がありません', author: '提案者',
    unknown: '退会メンバー', comments: 'コメント', writeComment: 'コメントを書く', postComment: 'コメントを投稿',
    deleteComment: 'コメントを削除', noComments: 'まだコメントはありません。', unassigned: '日付未定',
    rule: '投票期限は 24 時間です。未投票のメンバーも含めた全員の人数で採否を判定します。',
    typeNames: { stay: '宿泊', transport: '移動', see: '見どころ', eat: 'グルメ', book: '事前予約', place: 'スポット', timeline: 'タイムライン', budget_note: '予算メモ' },
    decision: { adopt: '採用する', reject: '採用しない' },
    cancel: '提案を取り消す', cancelAsk: 'この提案を取り消しますか？投票・コメント・写真も一緒に削除されます。', cancelYes: '取り消す', cancelNo: '残す',
  },
  ko: {
    heading: '토론', notebook: '여행 토론 노트', newArrangement: '일정 추가', closeSheet: '닫기',
    shortTabs: { open: '투표 중', closed: '마감', checklist: '체크리스트', budget: '예산' }, extra: '시간, 장소, 비용, 사진 (선택)', arrangement: '일정 추가', open: '진행 중인 제안', closed: '마감된 제안',
    noOpen: '진행 중인 제안이 없습니다.', noClosed: '마감된 제안이 아직 없습니다.', place: '장소', placeHint: '장소를 검색하거나 입력한 이름을 그대로 사용하세요', required: '날짜와 제목만 필수입니다.', missingDay: '여행 날짜를 선택하세요.',
    photos: '사진 (선택)', photoHint: 'JPG, PNG, WebP, GIF 최대 5장(장당 최대 20 MB). 이 그룹에서만 볼 수 있으며 원본에 위치 정보가 포함될 수 있습니다.', tooManyPhotos: '일정당 사진은 최대 5장까지 선택할 수 있습니다.', removePhoto: '제거 ',
    saving: '저장 중…', title: '제목', description: '설명', day: '여행 날짜', time: '시간',
    estimate: '예상 비용', currency: '통화 코드', voteCheck: '투표 올리기', publish: '투표에 부치기',
    direct: '바로 추가', addedDirect: '투표 없이 타임라인에 추가되었습니다.', posted: '제안이 등록되었습니다.', error: '저장하지 못했습니다. 다시 시도해 주세요.', blankTitle: '제목을 입력하세요.',
    badPrice: '유효한 금액과 영문 3자리 통화 코드를 입력하세요.',
    endsIn: '남은 투표 시간', awaiting: '투표가 마감되어 결과를 기다리는 중입니다.', adopted: '채택됨',
    rejected: '미채택', voters: '투표 현황', noVoters: '아직 투표가 없습니다', author: '제안자',
    unknown: '나간 멤버', comments: '댓글', writeComment: '댓글 작성', postComment: '댓글 등록',
    deleteComment: '댓글 삭제', noComments: '아직 댓글이 없습니다.', unassigned: '날짜 미정',
    rule: '투표는 24시간 동안 진행됩니다. 미투표자를 포함한 전체 그룹 인원을 기준으로 채택 여부를 결정합니다.',
    typeNames: { stay: '숙소', transport: '교통', see: '볼거리', eat: '먹거리', book: '사전 예약', place: '장소', timeline: '타임라인', budget_note: '예산 메모' },
    decision: { adopt: '채택', reject: '반대' },
    cancel: '제안 취소', cancelAsk: '이 제안을 취소할까요? 투표, 댓글, 사진도 함께 삭제됩니다.', cancelYes: '취소하기', cancelNo: '유지하기',
  },
  ms: {
    heading: 'Perbincangan', notebook: 'Buku nota perbincangan perjalanan', newArrangement: 'Tambah susunan', closeSheet: 'Tutup',
    shortTabs: { open: 'Undian', closed: 'Tamat', checklist: 'Semak', budget: 'Bajet' }, extra: 'Masa, tempat, kos dan foto (pilihan)', arrangement: 'Tambah susunan', open: 'Cadangan terbuka', closed: 'Cadangan ditutup',
    noOpen: 'Tiada cadangan terbuka buat masa ini.', noClosed: 'Belum ada cadangan ditutup.', place: 'Tempat', placeHint: 'Cari mengikut nama, atau kekalkan teks anda', required: 'Hanya hari perjalanan dan tajuk diperlukan.', missingDay: 'Pilih hari perjalanan.',
    photos: 'Foto (pilihan)', photoHint: 'Sehingga 5 fail JPG, PNG, WebP atau GIF, maksimum 20 MB setiap satu. Hanya kumpulan ini boleh melihatnya. Fail asal mungkin mengandungi lokasi.', tooManyPhotos: 'Pilih sehingga 5 foto bagi setiap susunan.', removePhoto: 'Buang ',
    saving: 'Menyimpan…', title: 'Tajuk', description: 'Butiran', day: 'Hari perjalanan', time: 'Masa',
    estimate: 'Anggaran kos', currency: 'Kod mata wang', voteCheck: 'Mulakan undian', publish: 'Hantar untuk undian',
    direct: 'Tambah terus', addedDirect: 'Ditambah ke garis masa tanpa undian.', posted: 'Cadangan disiarkan.', error: 'Tidak dapat disimpan. Cuba lagi.', blankTitle: 'Masukkan tajuk.',
    badPrice: 'Masukkan jumlah yang sah dan, jika diisi, kod mata wang tiga huruf.',
    endsIn: 'Baki masa undian', awaiting: 'Undian tamat; menunggu keputusan.', adopted: 'Diterima',
    rejected: 'Tidak diterima', voters: 'Siapa yang mengundi', noVoters: 'Belum ada undian', author: 'Dicadangkan oleh',
    unknown: 'Bekas ahli', comments: 'Komen', writeComment: 'Tulis komen', postComment: 'Hantar komen',
    deleteComment: 'Padam komen', noComments: 'Belum ada komen.', unassigned: 'Tiada hari dipilih',
    rule: 'Undian berlangsung selama 24 jam. Keputusan mengambil kira semua ahli dalam kumpulan termasuk yang belum mengundi.',
    typeNames: { stay: 'Penginapan', transport: 'Pengangkutan', see: 'Lihat', eat: 'Makan', book: 'Tempah awal', place: 'Tempat', timeline: 'Garis masa', budget_note: 'Nota bajet' },
    decision: { adopt: 'Terima', reject: 'Tolak' },
    cancel: 'Batal cadangan', cancelAsk: 'Batalkan cadangan ini? Undian, komen dan fotonya akan dipadam.', cancelYes: 'Ya, batalkan', cancelNo: 'Simpan',
  },
}

function dayLabel(day: number, language: Language) {
  return formatDayLabel(day, language)
}

export function formatTimeRemaining(deadline: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)) || 0
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':')
}

function Avatar({ name }: { name: string }) {
  const first = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?'
  return <span className="discussion-avatar-name">
    <span className="discussion-avatar" aria-hidden="true">{first}</span>
    <span>{name}</span>
  </span>
}

function useAction(perform: Perform) {
  const running = useRef(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function run(action: DiscussionAction) {
    if (running.current) return false
    running.current = true
    setPending(true)
    setFailed(false)
    try {
      const success = await perform(action)
      setFailed(!success)
      return success
    } catch {
      setFailed(true)
      return false
    } finally {
      running.current = false
      setPending(false)
    }
  }
  return { run, pending, failed }
}

const freshFields = {
  title: '', description: '', place: '', day: '', time: '', amount: '', currency: '', asProposal: false,
}

function ArrangementForm({ days, perform, demo, onDone }: {
  days: TripDay[]; perform: Perform; demo: boolean; onDone?: (result: 'posted' | 'addedDirect') => void
}) {
  const { language } = useT()
  const l = copy[language]
  const formId = useId()
  const [fields, setFields] = useState(freshFields)
  const [files, setFiles] = useState<File[]>([])
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null)
  const [inputError, setInputError] = useState<'blankTitle' | 'missingDay' | 'badPrice' | 'tooManyPhotos' | ''>('')
  const [success, setSuccess] = useState<'posted' | 'addedDirect' | ''>('')
  const { run, pending, failed } = useAction(perform)
  const asProposal = fields.asProposal
  const update = <K extends keyof typeof freshFields>(key: K, value: typeof freshFields[K]) => {
    setFields(previous => ({ ...previous, [key]: value }))
    setInputError('')
    setSuccess('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fields.title.trim()) {
      setInputError('blankTitle')
      return
    }
    if (!days.some(day => day.date === fields.day)) {
      setInputError('missingDay')
      return
    }
    const currency = fields.currency.trim().toUpperCase()
    const usePrice = fields.amount.trim() !== ''
    const cost = Number(fields.amount)
    if ((usePrice && (!Number.isFinite(cost) || cost < 0 || cost >= 1e9)) || (currency && !/^[A-Z]{3}$/.test(currency))) {
      setInputError('badPrice')
      return
    }
    const ok = await run({
      kind: 'add',
      ...(files.length ? { files } : {}),
      entry: {
        type: 'place', title: fields.title.trim(), simple_proposal: true, arrangement: true,
        ...(fields.place.trim() ? { location_name: fields.place } : {}),
        ...(coordinates ? { lng: coordinates[0], lat: coordinates[1] } : {}),
        ...(fields.description.trim() ? { body: fields.description.trim() } : {}),
        day_date: fields.day,
        ...(fields.time ? { time: fields.time } : {}),
        ...(usePrice ? { cost_estimate: cost } : {}),
        ...(currency ? { currency } : {}),
        as_proposal: asProposal,
      },
    })
    if (ok) {
      setFields(freshFields)
      setCoordinates(null)
      setFiles([])
      const result = asProposal ? 'posted' : 'addedDirect'
      if (onDone) onDone(result)
      else setSuccess(result)
    }
  }

  return <form className="discussion-form notebook-editor" aria-labelledby={formId} onSubmit={submit}>
    <h3 id={formId}>{l.arrangement}</h3>
    <p className="discussion-meta">{l.required}</p>
    <fieldset disabled={pending}>
      <div className="discussion-fields">
        <label className="discussion-span notebook-note-title">{l.title}<input maxLength={100} value={fields.title}
          onChange={event => update('title', event.target.value)} required /></label>
        <label className="discussion-span notebook-note-body">{l.description}<textarea maxLength={2000} rows={6} value={fields.description}
          onChange={event => update('description', event.target.value)} /></label>
        <fieldset className="discussion-span notebook-days">
          <legend>{l.day}</legend>
          <div className="notebook-day-grid">
            {days.map(({ day, date }) => <label key={date} className="notebook-day">
              <input type="radio" name={formId + '-trip-day'} value={date} checked={fields.day === date}
                onChange={() => update('day', date)} required />
              <span>{dayLabel(day, language)}</span>
            </label>)}
          </div>
        </fieldset>
        <details className="discussion-span notebook-extras">
          <summary>{l.extra}</summary>
          <div className="discussion-fields">
        <div className="discussion-span">
          <label>{l.photos}<input type="file" accept={ORIGINAL_PHOTO_ACCEPT} multiple
            aria-describedby={formId + '-photos-note'} onChange={event => {
              const selected = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (!selected.length) return
              if (files.length + selected.length > MAX_ARRANGEMENT_PHOTOS) { setInputError('tooManyPhotos'); return }
              setFiles([...files, ...selected]); setInputError(''); setSuccess('')
            }} /></label>
          <small id={formId + '-photos-note'}>{l.photoHint}</small>
          {!!files.length && <ul className="arrangement-file-list">{files.map((file, index) =>
            <li key={file.name + ':' + index}>{file.name}
              <button className="discussion-btn" aria-label={l.removePhoto + file.name} type="button"
                onClick={() => { setFiles(files.filter((_, i) => i !== index)); setInputError('') }}>×</button>
            </li>)}</ul>}
        </div>
        <label className="discussion-span">{l.place}<input autoComplete="off" placeholder={l.placeHint}
          maxLength={160} value={fields.place} onChange={event => { update('place', event.target.value); setCoordinates(null) }} /></label>
        <PlaceBinding title={fields.place} demo={demo} coordinates={coordinates} onChoose={setCoordinates} />

        <label className="discussion-span">{l.time}<input type="time" value={fields.time}
          onChange={event => update('time', event.target.value)} /></label>
        <label>{l.estimate}<input type="number" inputMode="decimal" min="0" max="999999999.99" step=".01"
          value={fields.amount} onChange={event => update('amount', event.target.value)} /></label>
        <label>{l.currency}<input value={fields.currency} maxLength={3} placeholder="EUR"
          autoCapitalize="characters" onChange={event => update('currency', event.target.value)} /></label>
          </div>
        </details>
      </div>
      <label className="discussion-check"><input type="checkbox" checked={fields.asProposal}
        onChange={event => update('asProposal', event.target.checked)} />{l.voteCheck}</label>
      <button className="discussion-btn discussion-primary" disabled={!fields.title.trim() || !fields.day}>{pending && files.length ? l.saving : asProposal ? l.publish : l.direct}</button>
    </fieldset>
    {success && <p role="status" className="discussion-meta">{l[success]}</p>}
    {(inputError || failed) && <p role="alert" className="discussion-error">{inputError ? l[inputError] : l.error}</p>}
  </form>
}

function ProposalCard({ proposal, snapshot, days, perform, now, photos }: {
  proposal: Proposal; snapshot: DiscussionSnapshot; days: TripDay[]; perform: Perform; now: number; photos?: readonly ArrangementPhoto[]
}) {
  const { language, locale } = useT()
  const l = copy[language]
  const headingId = useId()
  const [comment, setComment] = useState('')
  const [asking, setAsking] = useState(false)
  const { run, pending, failed } = useAction(perform)
  const votes = snapshot.votes.filter(vote => vote.proposal_id === proposal.id)
  const comments = snapshot.comments.filter(entry => entry.proposal_id === proposal.id)
  const name = (id: string) => snapshot.members.find(member => member.id === id)?.display_name ?? l.unknown
  const day = days.find(entry => entry.date === proposal.day_date)
  const open = proposal.status === 'open'
  const ended = Date.parse(proposal.deadline_at) <= now
  const canCancel = open && !ended && proposal.created_by === snapshot.memberId
  const ownVote = votes.find(vote => vote.member_id === snapshot.memberId)?.choice
  const voteLabel = (choice: typeof choices[number], count: number) => l.decision[choice] + ' (' + count + ')'
  const displayCost = proposal.cost_estimate !== null && proposal.currency
    ? new Intl.NumberFormat(locale, { style: 'currency', currency: proposal.currency }).format(proposal.cost_estimate)
    : proposal.cost_estimate !== null ? new Intl.NumberFormat(locale).format(proposal.cost_estimate) : proposal.currency

  async function postComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = comment.trim()
    if (body && await run({ kind: 'comment', proposalId: proposal.id, body })) setComment('')
  }

  return <article className="discussion-paper discussion-proposal" aria-labelledby={headingId}>
    <header className="discussion-caption">
      <div>
        {proposal.type !== 'place' && <p className="discussion-type">{l.typeNames[proposal.type]}</p>}
        <h4 id={headingId}>{proposal.title}</h4>
      </div>
      {open
        ? <span className="discussion-countdown">{ended ? l.awaiting : <><span>{l.endsIn}</span> <time dateTime={proposal.deadline_at}>
          {formatTimeRemaining(proposal.deadline_at, now)}
        </time></>}</span>
        : <span className={'discussion-result discussion-' + proposal.status}>{l[proposal.status as 'adopted' | 'rejected']}</span>}
    </header>
    <div className="discussion-details">
      <span className="discussion-signer">{l.author} <Avatar name={name(proposal.created_by)} /></span>
      <span>{day ? dayLabel(day.day, language) : proposal.day_date ?? l.unassigned}
        {proposal.time ? ' · ' + proposal.time.slice(0, 5) : ''}</span>
      {displayCost !== null && <span>{l.estimate}: {displayCost}</span>}
      {canCancel && !asking && <button type="button" className="discussion-btn discussion-cancel" disabled={pending}
        onClick={() => setAsking(true)}>{l.cancel}</button>}
    </div>
    {canCancel && asking && <div className="discussion-cancel-ask" role="group" aria-label={l.cancel}>
      <p>{l.cancelAsk}</p>
      <div>
        <button type="button" className="discussion-btn discussion-cancel-yes" disabled={pending}
          onClick={() => void run({ kind: 'cancelProposal', proposalId: proposal.id }).then(done => { if (!done) setAsking(false) })}>{l.cancelYes}</button>
        <button type="button" className="discussion-btn" disabled={pending} autoFocus onClick={() => setAsking(false)}>{l.cancelNo}</button>
      </div>
    </div>}
    {proposal.location_name && <p className="discussion-message">{l.place}: {proposal.location_name}</p>}
    {proposal.body && <ArrangementNote className="discussion-message" body={proposal.body} />}
    {!!photos?.length && <div className="proposal-arrangement-photos">
      <ArrangementPhotoStack title={proposal.title} photos={photos} />
    </div>}
    <div className="discussion-vote-list" role="group" aria-label={l.voters}>
      {choices.map(choice => {
        const voters = votes.filter(vote => vote.choice === choice)
        const label = voteLabel(choice, voters.length)
        return <div key={choice} className="discussion-vote-column">
          {open ? <button className="discussion-btn discussion-vote" type="button"
            aria-pressed={ownVote === choice} disabled={pending || ended}
            onClick={() => void run({ kind: 'vote', proposalId: proposal.id, choice })}>{label}</button>
            : <p className="discussion-closed-count">{label}</p>}
          {voters.length ? <ul>{voters.map(vote => <li key={vote.member_id}><Avatar name={name(vote.member_id)} /></li>)}</ul>
            : <p className="discussion-meta">{l.noVoters}</p>}
        </div>
      })}
    </div>
    <div className="discussion-comments">
      <h5>{l.comments}</h5>
      {comments.length ? <ul className="discussion-comment-list">{comments.map(entry => <li key={entry.id}>
        <div className="discussion-comment-head">
          <Avatar name={name(entry.member_id)} />
          {entry.member_id === snapshot.memberId && <button type="button" className="discussion-btn" disabled={pending}
            onClick={() => void run({ kind: 'removeComment', commentId: entry.id })}>{l.deleteComment}</button>}
        </div>
        <p className="discussion-message">{entry.body}</p>
      </li>)}</ul> : <p className="discussion-meta">{l.noComments}</p>}
      <form onSubmit={postComment}>
        <label className="notebook-note-body">{l.writeComment}<textarea value={comment} maxLength={2000} rows={2}
          onChange={event => setComment(event.target.value)} disabled={pending} required /></label>
        <button className="discussion-btn discussion-primary" disabled={pending || !comment.trim()}>{l.postComment}</button>
      </form>
    </div>
    {failed && <p role="alert" className="discussion-error">{l.error}</p>}
  </article>
}

export function DiscussionPanel({ snapshot, start, end, perform, demo = false, photosByProposal }: {
  snapshot: DiscussionSnapshot; start: string; end: string; perform: Perform; demo?: boolean; photosByProposal?: Record<string, ArrangementPhoto[]>
}) {
  const { language } = useT()
  const l = copy[language]
  const sectionId = useId()
  const tabs = ['open', 'closed', 'checklist', 'budget'] as const
  type Tab = typeof tabs[number]
  const [active, setActive] = useState<Tab>('open')
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})
  const sheet = useRef<HTMLDialogElement>(null)
  const sheetTrigger = useRef<HTMLButtonElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [added, setAdded] = useState<'posted' | 'addedDirect' | ''>('')
  const [now, setNow] = useState(() => Date.now())
  const proposals = snapshot.proposals.filter(proposal => proposal.as_proposal)
  const openCount = proposals.filter(proposal => proposal.status === 'open').length
  const hasOpen = openCount > 0
  const showSheet = () => {
    const dialog = sheet.current
    if (!dialog) return
    setAdded('')
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    setSheetOpen(true)
  }
  const hideSheet = () => {
    const dialog = sheet.current
    if (dialog && typeof dialog.close === 'function') dialog.close()
    else { dialog?.removeAttribute('open'); setSheetOpen(false); sheetTrigger.current?.focus() }
  }
  const days = isIsoDate(start) && isIsoDate(end) ? dayTabs(start, end) : []
  useEffect(() => {
    if (!hasOpen) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasOpen])

  return <section className="discussion-panel" aria-labelledby={sectionId}>
    <header className="discussion-intro">
      <div className="discussion-intro-row">
        <h2 id={sectionId}>{l.heading}</h2>
        <button ref={sheetTrigger} type="button" className="discussion-btn discussion-primary discussion-add"
          aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={showSheet}>
          <span aria-hidden="true">＋</span>{l.newArrangement}
        </button>
      </div>
      <p>{l.rule}</p>
    </header>
    {added && <p role="status" className="discussion-added">{l[added]}</p>}
    <dialog ref={sheet} className="arrangement-sheet" aria-label={l.newArrangement}
      onClose={() => { setSheetOpen(false); sheetTrigger.current?.focus() }}>
      <div className="arrangement-sheet-head">
        <span className="arrangement-sheet-grip" aria-hidden="true" />
        <button type="button" className="discussion-btn arrangement-sheet-close" aria-label={l.closeSheet} onClick={hideSheet}>×</button>
      </div>
      <ArrangementForm days={days} perform={perform} demo={demo} onDone={result => {
        hideSheet()
        setAdded(result)
        if (result === 'posted') setActive('open')
      }} />
    </dialog>
    <div className="notebook">
      <div role="tablist" aria-label={l.notebook} className="notebook-tabs">
        {tabs.map((tab, index) => <button type="button" key={tab} role="tab"
          id={sectionId + '-tab-' + tab} aria-controls={sectionId + '-page-' + tab}
          aria-selected={active === tab} tabIndex={active === tab ? 0 : -1}
          ref={element => { tabRefs.current[tab] = element }}
          onClick={() => setActive(tab)}
          onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
              : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
              : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
            if (next === null) return
            event.preventDefault()
            setActive(tabs[next])
            tabRefs.current[tabs[next]]?.focus()
          }}><span>{l.shortTabs[tab]}</span>
          {tab === 'open' && openCount > 0 && <span className="notebook-tab-count" aria-hidden="true">{openCount}</span>}</button>)}
      </div>
      <div className="notebook-paper">
        {tabs.map(tab => {
          const entries = proposals.filter(proposal => (proposal.status === 'open') === (tab === 'open'))
          const titleId = sectionId + '-' + tab
          return <div key={tab} role="tabpanel" tabIndex={0} hidden={active !== tab}
            id={sectionId + '-page-' + tab} aria-labelledby={sectionId + '-tab-' + tab}>
            {tab === 'checklist' || tab === 'budget' ?
                <DirectTripLists snapshot={snapshot} perform={perform} manage section={tab} />
              : <section aria-labelledby={titleId} className="discussion-proposals">
                <h3 id={titleId}>{l[tab]}</h3>
                {entries.length ? entries.map(proposal => <ProposalCard key={proposal.id} proposal={proposal}
                  snapshot={snapshot} days={days} perform={perform} now={now} photos={photosByProposal?.[proposal.id]} />)
                  : <p className="discussion-meta">{tab === 'open' ? l.noOpen : l.noClosed}</p>}
              </section>}
          </div>
        })}
      </div>
    </div>
  </section>
}

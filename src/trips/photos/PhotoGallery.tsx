import { ORIGINAL_PHOTO_ACCEPT } from './originalPhoto'
import { shiftDate } from '../dates'
import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Icon } from '../../components/Icon'
import { useT, type Language } from '../../i18n/Language'
import { formatDayLabel } from '../../i18n/locale'
import { countryImage } from '../countries'
import { dayTabs, isIsoDate } from '../dates'
import { PHOTO_CAPTION_LIMIT, type PhotoDraft, type PhotoUploadProgress, type PhotoView } from './photoTypes'
import './photo-gallery.css'

type Props = {
  dayDate: string
  start: string
  end: string
  photos: PhotoView[]
  members: readonly { id: string; display_name: string }[]
  memberId: string
  creatorMemberId: string | null
  visitSeed: string
  demo?: boolean
  busy?: boolean
  unavailable?: boolean
  onUpload?: (drafts: readonly PhotoDraft[], day: string, progress: (state: PhotoUploadProgress) => void) => Promise<void>
  onDownload?: (photo: PhotoView, filename: string) => Promise<void>
  onDelete?: (photo: PhotoView) => Promise<void>
  needsDriveReconnect?: boolean
  onReconnectDrive?: () => Promise<void> | void
}

const labels: Record<Language, {
  gallery: string; openDayGallery: string; close: string; empty: string; openPhoto: string
  photo: string; library: string; camera: string; libraryInput: string
  cameraInput: string; uploadDay: string; back: string; prev: string
  next: string; delete: string; download: string; cancel: string
  confirm: string; asking: string; uploader: string
  unknown: string; demoUploader: string; missing: string
  privacy: string; demo: string; preview: string; working: string; unavailable: string
  checking: string; uploading: string; uploaded: string; previewSaved: string
  removed: string; failed: string; too_large: string
  captionFor: (name: string) => string
  caption: string; captionHint: string; upload: string; caption_too_long: string
  invalid_type: string; offline: string; quota: string; drive_auth: string
  partial: (done: number, total: number) => string
}> = {
  zh: {
    gallery: '旅行相册', openDayGallery: '打开当天相册', close: '关闭相册', empty: '当天还没有照片。', openPhoto: '查看照片',
    photo: '照片', library: '从相册选择照片', camera: '拍照上传', libraryInput: '相册文件输入',
    cameraInput: '相机文件输入', uploadDay: '上传到哪一天', back: '返回照片列表', prev: '上一张',
    next: '下一张', delete: '删除照片', download: '下载照片', cancel: '取消',
    confirm: '确认删除', asking: '确认永久删除这张照片？这也会从你的 Google Drive 中移除对应文件。', uploader: '上传者',
    unknown: '旅行成员', demoUploader: '示例成员', missing: '暂时无法显示这张照片。',
    privacy: '照片保存在你的 Google Drive（TripMate Photos 文件夹）中，仅本组成员可见。原文件可能含拍摄时间或位置。',
    demo: '示例不支持上传照片。', preview: '仅供测试。照片和配文只留在当前页面，刷新后清空，不会上传。', working: '正在读取照片…', unavailable: '暂时无法读取相册，请稍后再试。',
    checking: '正在检查原图', uploading: '正在上传照片到 Google Drive', uploaded: '照片已上传到', previewSaved: '测试照片已添加到',
    removed: '照片已删除。', failed: '操作失败，请重试。', too_large: '照片超出大小限制：每张最多 20 MB。',
    captionFor: (name: string) => name + '的配文（选填）',
    caption: '配文（选填）', captionHint: '给照片加一句话', upload: '上传照片', caption_too_long: '每张照片的配文最多 80 字。',
    invalid_type: '无法读取图片。支持 JPG、PNG、WebP 和 GIF。',
    offline: '目前离线。恢复网络连接后再试。', quota: 'Google Drive 存储空间不足或配额已满。',
    drive_auth: '请先重新连接 Google Drive 后再上传或下载原图。',
    partial: (done: number, total: number) => '已上传 ' + done + ' / ' + total + ' 张。',
  },
  'zh-TW': {
    gallery: '旅行相簿', openDayGallery: '開啟當天相簿', close: '關閉相簿', empty: '當天還沒有照片。', openPhoto: '查看照片',
    photo: '照片', library: '從相簿選擇照片', camera: '拍照上傳', libraryInput: '相簿檔案輸入',
    cameraInput: '相機檔案輸入', uploadDay: '上傳到哪一天', back: '返回照片清單', prev: '上一張',
    next: '下一張', delete: '刪除照片', download: '下載照片', cancel: '取消',
    confirm: '確認刪除', asking: '確認永久刪除這張照片？這也會從你的 Google 雲端硬碟移除對應檔案。', uploader: '上傳者',
    unknown: '旅行成員', demoUploader: '範例成員', missing: '暫時無法顯示這張照片。',
    privacy: '照片儲存在你的 Google 雲端硬碟（TripMate Photos 資料夾）中，僅本組成員可見。原始檔案可能含拍攝時間或位置。',
    demo: '範例不支援上傳照片。', preview: '僅供測試。照片和配文只留在目前頁面，重新整理後清空，不會上傳。', working: '正在讀取照片…', unavailable: '暫時無法讀取相簿，請稍後再試。',
    checking: '正在檢查原圖', uploading: '正在上傳照片到 Google 雲端硬碟', uploaded: '照片已上傳到', previewSaved: '測試照片已新增到',
    removed: '照片已刪除。', failed: '操作失敗，請重試。', too_large: '照片超出大小限制：每張最多 20 MB。',
    captionFor: (name: string) => name + '的配文（選填）',
    caption: '配文（選填）', captionHint: '給照片加一句話', upload: '上傳照片', caption_too_long: '每張照片的配文最多 80 字。',
    invalid_type: '無法讀取圖片。支援 JPG、PNG、WebP 和 GIF。',
    offline: '目前離線。恢復網路連線後再試。', quota: 'Google 雲端硬碟儲存空間不足或配額已滿。',
    drive_auth: '請先重新連線 Google 雲端硬碟後再上傳或下載原圖。',
    partial: (done: number, total: number) => '已上傳 ' + done + ' / ' + total + ' 張。',
  },
  en: {
    gallery: 'Trip photo gallery', openDayGallery: 'Open day gallery', close: 'Close photo gallery', empty: 'No photos for this day yet.', openPhoto: 'Open photo',
    photo: 'Photo', library: 'Choose photo files', camera: 'Take a photo', libraryInput: 'Photo library file input',
    cameraInput: 'Camera file input', uploadDay: 'Upload to day', back: 'Back to photo grid', prev: 'Previous photo',
    next: 'Next photo', delete: 'Delete photo', download: 'Download photo', cancel: 'Cancel',
    confirm: 'Confirm delete', asking: 'Permanently delete this photo from this trip and Google Drive?', uploader: 'Uploaded by',
    unknown: 'Group member', demoUploader: 'Demo member', missing: 'This photo is temporarily unavailable.',
    privacy: 'Photos are stored in your Google Drive (TripMate Photos folder) and visible to trip members. Original files may include capture dates or location.',
    demo: 'Uploads are disabled in the demo.', preview: 'Test only. Photos and captions stay in this page and clear when refreshed; nothing is uploaded.', working: 'Loading photos…', unavailable: 'The photo gallery is temporarily unavailable.',
    checking: 'Checking original files', uploading: 'Uploading photos to Google Drive', uploaded: 'Photos uploaded to', previewSaved: 'Test photos added to',
    removed: 'Photo deleted.', failed: 'Could not finish. Try again.', too_large: 'This photo is over the 20 MB per-file limit.',
    captionFor: (name: string) => 'Caption for ' + name + ' (optional)',
    caption: 'Caption (optional)', captionHint: 'Write a line about this photo', upload: 'Upload photos', caption_too_long: 'Keep each caption to 80 characters or fewer.',
    invalid_type: 'Could not read the image. Use JPG, PNG, WebP or GIF.',
    offline: 'You are offline. Reconnect and try again.', quota: 'Your Google Drive storage quota is full.',
    drive_auth: 'Reconnect Google Drive first to upload or download original photos.',
    partial: (done: number, total: number) => 'Uploaded ' + done + ' of ' + total + ' photos.',
  },
  ja: {
    gallery: '旅行アルバム', openDayGallery: 'この日のアルバムを開く', close: 'アルバムを閉じる', empty: 'この日の写真はまだありません。', openPhoto: '写真を見る',
    photo: '写真', library: '写真を選択', camera: '写真を撮る', libraryInput: 'アルバムのファイル選択',
    cameraInput: 'カメラのファイル選択', uploadDay: 'アップロード先の日程', back: '一覧に戻る', prev: '前の写真',
    next: '次の写真', delete: '写真を削除', download: '写真をダウンロード', cancel: 'キャンセル',
    confirm: '削除を確定', asking: 'この写真を完全に削除しますか？Google ドライブのファイルも削除されます。', uploader: '投稿者',
    unknown: 'グループメンバー', demoUploader: 'サンプルメンバー', missing: 'この写真は現在表示できません。',
    privacy: '写真はあなたの Google ドライブ（TripMate Photos フォルダ）に保存され、グループメンバーのみ閲覧できます。原本には撮影日時や位置情報が含まれる場合があります。',
    demo: 'サンプルでは写真をアップロードできません。', preview: 'テスト用です。写真とキャプションはこのページのみに保持され、更新すると消えます。', working: '写真を読み込み中…', unavailable: 'アルバムを一時的に読み込めません。',
    checking: '原本ファイルを確認中', uploading: 'Google ドライブへアップロード中', uploaded: '写真をアップロードしました：', previewSaved: 'テスト写真を追加しました：',
    removed: '写真を削除しました。', failed: '操作を完了できませんでした。もう一度お試しください。', too_large: 'ファイルサイズが上限（1 枚 20 MB）を超えています。',
    captionFor: (name: string) => name + ' のキャプション（任意）',
    caption: 'キャプション（任意）', captionHint: '写真にひとこと添える', upload: '写真をアップロード', caption_too_long: 'キャプションは 80 文字以内で入力してください。',
    invalid_type: '画像を読み込めませんでした。JPG・PNG・WebP・GIF を使用してください。',
    offline: 'オフラインです。接続を回復してから再試行してください。', quota: 'Google ドライブの保存容量が不足しています。',
    drive_auth: '原本のアップロード・ダウンロードには Google ドライブの再接続が必要です。',
    partial: (done: number, total: number) => done + ' / ' + total + ' 枚をアップロードしました。',
  },
  ko: {
    gallery: '여행 사진첩', openDayGallery: '이날의 사진첩 열기', close: '사진첩 닫기', empty: '이날의 사진이 아직 없습니다.', openPhoto: '사진 보기',
    photo: '사진', library: '사진 파일 선택', camera: '사진 촬영', libraryInput: '사진 라이브러리 파일 입력',
    cameraInput: '카메라 파일 입력', uploadDay: '업로드할 날짜', back: '사진 목록으로 돌아가기', prev: '이전 사진',
    next: '다음 사진', delete: '사진 삭제', download: '사진 다운로드', cancel: '취소',
    confirm: '삭제 확인', asking: '이 사진을 여행과 Google 드라이브에서 영구 삭제할까요?', uploader: '올린 사람',
    unknown: '그룹 멤버', demoUploader: '샘플 멤버', missing: '이 사진은 일시적으로 표시할 수 없습니다.',
    privacy: '사진은 내 Google 드라이브(TripMate Photos 폴더)에 저장되며 그룹 멤버만 볼 수 있습니다. 원본 파일에는 촬영 시간이나 위치가 포함될 수 있습니다.',
    demo: '샘플에서는 사진 업로드가 지원되지 않습니다.', preview: '테스트 전용입니다. 사진과 설명은 현재 페이지에만 남으며 새로고침 시 사라집니다.', working: '사진 불러오는 중…', unavailable: '사진첩을 일시적으로 불러올 수 없습니다.',
    checking: '원본 파일 확인 중', uploading: 'Google 드라이브에 사진 업로드 중', uploaded: '사진 업로드 완료:', previewSaved: '테스트 사진 추가됨:',
    removed: '사진이 삭제되었습니다.', failed: '작업을 완료하지 못했습니다. 다시 시도해 주세요.', too_large: '사진 크기가 파일당 최대 20 MB 제한을 초과했습니다.',
    captionFor: (name: string) => name + ' 설명 (선택)',
    caption: '설명 (선택)', captionHint: '사진에 한 줄 남기기', upload: '사진 업로드', caption_too_long: '사진 설명은 80자 이내로 입력하세요.',
    invalid_type: '이미지를 읽을 수 없습니다. JPG, PNG, WebP 또는 GIF를 사용하세요.',
    offline: '오프라인 상태입니다. 네트워크에 다시 연결한 뒤 시도하세요.', quota: 'Google 드라이브 저장 공간이 부족합니다.',
    drive_auth: '원본 사진을 업로드하거나 다운로드하려면 먼저 Google 드라이브를 다시 연결하세요.',
    partial: (done: number, total: number) => total + '장 중 ' + done + '장 업로드됨.',
  },
  ms: {
    gallery: 'Galeri foto perjalanan', openDayGallery: 'Buka galeri hari ini', close: 'Tutup galeri foto', empty: 'Belum ada foto untuk hari ini.', openPhoto: 'Buka foto',
    photo: 'Foto', library: 'Pilih fail foto', camera: 'Ambil foto', libraryInput: 'Input fail pustaka foto',
    cameraInput: 'Input fail kamera', uploadDay: 'Muat naik ke hari', back: 'Kembali ke grid foto', prev: 'Foto sebelumnya',
    next: 'Foto seterusnya', delete: 'Padam foto', download: 'Muat turun foto', cancel: 'Batal',
    confirm: 'Sahkan padam', asking: 'Padam foto ini secara kekal daripada perjalanan ini dan Google Drive?', uploader: 'Dimuat naik oleh',
    unknown: 'Ahli kumpulan', demoUploader: 'Ahli contoh', missing: 'Foto ini tidak tersedia buat sementara waktu.',
    privacy: 'Foto disimpan dalam Google Drive anda (folder TripMate Photos) dan boleh dilihat oleh ahli perjalanan. Fail asal mungkin mengandungi tarikh atau lokasi.',
    demo: 'Muat naik dinyahdayakan dalam demo.', preview: 'Untuk ujian sahaja. Foto dan kapsyen kekal di halaman ini dan hilang apabila dimuat semula.', working: 'Memuatkan foto…', unavailable: 'Galeri foto tidak tersedia buat sementara waktu.',
    checking: 'Menyemak fail asal', uploading: 'Memuat naik foto ke Google Drive', uploaded: 'Foto dimuat naik ke', previewSaved: 'Foto ujian ditambah ke',
    removed: 'Foto dipadam.', failed: 'Tidak dapat diselesaikan. Cuba lagi.', too_large: 'Foto ini melebihi had 20 MB bagi setiap fail.',
    captionFor: (name: string) => 'Kapsyen untuk ' + name + ' (pilihan)',
    caption: 'Kapsyen (pilihan)', captionHint: 'Tulis sebaris tentang foto ini', upload: 'Muat naik foto', caption_too_long: 'Hadkan setiap kapsyen kepada 80 aksara atau kurang.',
    invalid_type: 'Tidak dapat membaca imej. Gunakan JPG, PNG, WebP atau GIF.',
    offline: 'Anda di luar talian. Sambung semula dan cuba lagi.', quota: 'Kuota storan Google Drive anda telah penuh.',
    drive_auth: 'Sambung semula Google Drive dahulu untuk memuat naik atau memuat turun foto asal.',
    partial: (done: number, total: number) => 'Berjaya memuat naik ' + done + ' daripada ' + total + ' foto.',
  },
}
type Copy = (typeof labels)[Language]
const slots = [0, 1, 2] as const
const frameInterval = 6_000
const stateKey = '__tripmatePhotoGallery'
const gapProperty = '--trip-photo-scrollbar-gap'

function hash(value: string) {
  let result = 2166136261
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619)
  result ^= result >>> 16
  result = Math.imul(result, 0x85ebca6b)
  result ^= result >>> 13
  result = Math.imul(result, 0xc2b2ae35)
  return (result ^ (result >>> 16)) >>> 0
}

export function selectPhotoFrames(photos: readonly PhotoView[], visitSeed: string, offset = 0) {
  const ordered = photos
    .map(photo => ({ photo, rank: hash(visitSeed + ':' + photo.id) }))
    .sort((a, b) => a.rank - b.rank || a.photo.id.localeCompare(b.photo.id))
  return slots.slice(0, ordered.length).map(index => ordered[(index + offset) % ordered.length].photo)
}

function usePhotoRotation(visit: string, imageCount: number, galleryOpen: boolean) {
  const [position, setPosition] = useState({ visit: '', offset: 0 })
  useEffect(() => {
    if (galleryOpen || imageCount < 2) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let interval: number | undefined
    const updateTimer = () => {
      window.clearInterval(interval)
      if (document.visibilityState === 'hidden' || reducedMotion?.matches) return
      interval = window.setInterval(() => {
        setPosition(previous => ({
          visit,
          offset: ((previous.visit === visit ? previous.offset : 0) + 1) % imageCount,
        }))
      }, frameInterval)
    }
    updateTimer()
    document.addEventListener('visibilitychange', updateTimer)
    reducedMotion?.addEventListener('change', updateTimer)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', updateTimer)
      reducedMotion?.removeEventListener('change', updateTimer)
    }
  }, [visit, imageCount, galleryOpen])
  return position.visit === visit ? position.offset : 0
}

const postcard = countryImage('PT')
const palettes = [
  ['#cbe6e1', '#557e72', '#b2d49c', '#f9cf81'],
  ['#f9dfd0', '#8e7156', '#e0a578', '#eee087'],
  ['#d4e1f1', '#537d8d', '#b5cadb', '#edd286'],
  ['#e4e8c5', '#76947e', '#b8aa7f', '#f1d9a7'],
]

function sampleArtwork(index: number) {
  const [sky, ridge, ground, sun] = palettes[index % palettes.length]
  const artwork = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">'
    + '<rect width="640" height="480" fill="' + sky + '"/>'
    + '<circle cx="' + (146 + index * 62) + '" cy="138" r="60" fill="' + sun + '"/>'
    + '<path d="M0 341 98 203l98 99 107-135 139 153 83-96 115 101v155H0z" fill="' + ridge + '"/>'
    + '<path d="M0 368q120-24 250 14t390-34v132H0z" fill="' + ground + '"/>'
    + '<path d="M188 480q123-128 209-102t57-35" fill="none" stroke="#f8edda" stroke-width="9" stroke-linecap="round" stroke-dasharray="8 15"/>'
    + '<path d="m67 147 25-7 18 7m290 36 23-10 24 10m18-36 14-7 18 7" fill="none" stroke="#fff8e9" stroke-width="4" stroke-linecap="round"/>'
    + '</svg>'
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artwork)
}

function coastalArtwork(index: number) {
  const subject = [
    '<path d="M112 187h45l10-83 32 0 7 83h60l40 13 31 40H61Z" fill="#e9c786"/><path d="M182 184h24l-5-91h-15z" fill="#fff1cf"/><path d="m182 93 12-14 12 14z" fill="#d96048"/><path d="M192 110h6m-8 33h10" stroke="#543d34" stroke-width="3"/>',
    '<path d="m116 215 31-48 13 13 31-53 36 56 24 4 27 37Z" fill="#bf976b"/><path d="m156 186 33-46 26 43m27 11 13-2 12 10" fill="none" stroke="#f4d6a1" stroke-width="5"/>',
    '<path d="M99 205h184v-20h-29v-21h-27v-18h-25v35h-35v-20h-37v20H99z" fill="#f7cf87"/><path d="m97 181 19-17 17 17m-6-20 20-16 21 16m-5 19 22-19 22 19m-9-35 16-15 14 15m-6 20 17-15 18 15m-9 18 17-13 19 13" fill="#ce694b" stroke="#965e44" stroke-width="2"/><path d="M115 186v8m30-26v10m34 6v8m35-39v12m24 7v10m26 6v9" stroke="#588b9a" stroke-width="4"/>',
  ][index]
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 250"><rect width="360" height="250" fill="#9fd7ed"/>'
    + '<path d="M0 126q105-10 190 3l170-9v130H0Z" fill="#5ea8c5"/><circle cx="70" cy="62" r="25" fill="#ffe2a1"/>'
    + '<path d="M18 99q22-12 35-5 4-11 19-8 8 1 11 8m145-25q17-10 29-4 6-11 20-8 8 2 13 8" fill="none" stroke="#fff7de" stroke-width="5" stroke-linecap="round"/>'
    + '<path d="M0 231q52-12 103-2t106-1 151-7v29H0Z" fill="#72c3d6"/>'
    + subject + '<path d="M12 210q13-4 28 0m253-6q15-4 32-1m-6 25q12-5 26-2M49 235q15-4 28 0" fill="none" stroke="#d1f1e8" stroke-width="3" stroke-linecap="round"/></svg>')
}

const demoPhotoCaptions: Record<Language, [string, string, string]> = {
  zh: ['梦想照片', '住宿照片', '旅途风景'],
  'zh-TW': ['夢想照片', '住宿照片', '旅途風景'],
  en: ['Dream photo', 'Where we stay', 'Along the way'],
  ja: ['あこがれの一枚', '泊まる場所', '旅の風景'],
  ko: ['꿈의 사진', '숙소 사진', '여행 풍경'],
  ms: ['Foto impian', 'Tempat penginapan', 'Sepanjang perjalanan'],
}

export function demoPhotos(dayDate: string, start: string, language: Language = 'zh'): PhotoView[] {
  const sources = dayDate === start ? [postcard ?? sampleArtwork(0), sampleArtwork(3), sampleArtwork(2)]
    : dayDate === shiftDate(start, 2) ? [0,1,2].map(coastalArtwork)
      : [...(postcard ? [postcard] : []), ...palettes.map((_, i) => sampleArtwork(i))]
  const captions = demoPhotoCaptions[language]
  return sources
    .map((url, i) => ({
      ...(dayDate === start && captions[i] ? { caption: captions[i] } : {}),
      id: 'photo-demo-' + i, group_id: 'demo', day_date: dayDate, uploader_member_id: 'photo-demo-member',
      storage_path: 'demo/sample-' + i + (url.startsWith('data:image/svg+xml') ? '.svg' : '.webp'), width: 640, height: 480, created_at: dayDate + 'T12:00:00Z', url,
    }))
}

function findError(value: unknown, l: Copy) {
  const message = value instanceof Error ? value.message
    : typeof value === 'object' && value !== null && 'message' in value ? String(value.message) : ''
  const partial = /^partial:(\d+):(\d+):([a-z_]+)$/.exec(message)
  const code = partial ? partial[3] : message
  const reason = code === 'too_large' || code === 'invalid_type' || code === 'offline' || code === 'quota' || code === 'caption_too_long' || code === 'drive_auth'
    ? l[code] : l.failed
  return partial ? l.partial(Number(partial[1]), Number(partial[2])) + ' ' + reason : reason
}

function downloadName(photo: PhotoView, index: number, tripDay?: number) {
  const extension = /\.(jpe?g|png|webp|gif|svg)$/i.exec(photo.storage_path)?.[1].toLowerCase() ?? 'webp'
  const date = tripDay ? 'day' + tripDay : isIsoDate(photo.day_date) ? photo.day_date : 'photo'
  return '旅伴-' + date + '-' + (index + 1) + '.' + extension
}

export function PhotoGallery({ dayDate, start, end, photos, members, memberId, creatorMemberId,
  visitSeed, demo, busy, unavailable, onUpload, onDownload, onDelete, needsDriveReconnect, onReconnectDrive }: Props) {
  const { language, t } = useT()
  const l = labels[language]
  const historyId = useId()
  const activeDialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const library = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const focusFrame = useRef<HTMLDivElement>(null)
  const gridButton = useRef<Map<string, HTMLButtonElement>>(new Map())
  const lastOpened = useRef<string | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const operation = useRef(false)
  const ownHistory = useRef(false)
  const historySequence = useRef(0)
  const historyToken = useRef('')
  const [opened, setOpened] = useState(false)
  const [focused, setFocused] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<PhotoDraft[]>([])
  const [uploadDay, setUploadDay] = useState(dayDate)
  const [progress, setProgress] = useState<PhotoUploadProgress | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const dayPhotos = photos.filter(photo => photo.day_date === dayDate)
  const displayed = demo && !dayPhotos.length ? demoPhotos(dayDate, start, language) : dayPhotos
  const available = displayed.filter(photo => photo.url)
  const frameVisit = visitSeed + ':' + dayDate
  const frameOffset = usePhotoRotation(frameVisit, available.length, opened)
  const frames = selectPhotoFrames(available, frameVisit, frameOffset)
  const days = isIsoDate(start) && isIsoDate(end) ? dayTabs(start, end) : []
  const number = days.find(day => day.date === dayDate)?.day
  const focusIndex = displayed.findIndex(photo => photo.id === focused)
  const focusPhoto = focusIndex === -1 ? null : displayed[focusIndex]
  const disabled = Boolean(pending || busy)
  const name = (photo: PhotoView) => members.find(member => member.id === photo.uploader_member_id)?.display_name
    ?? (demo && photo.uploader_member_id === 'photo-demo-member' ? l.demoUploader : l.unknown)
  const datedLabel = (day: number, languageCode: Language) => formatDayLabel(day, languageCode)

  function closeNative() {
    const dialog = activeDialog.current
    if (dialog?.open) dialog.close()
    document.documentElement.style.removeProperty(gapProperty)
    setOpened(false)
    setFocused(null)
    setConfirmId(null)
    trigger.current?.focus({ preventScroll: true })
  }

  function close() {
    const goBack = ownHistory.current && history.state?.[stateKey] === historyToken.current
    ownHistory.current = false
    closeNative()
    if (goBack) history.back()
  }

  useEffect(() => {
    function onHistory(event: PopStateEvent) {
      if (!activeDialog.current?.open || event.state?.[stateKey] === historyToken.current) return
      ownHistory.current = false
      activeDialog.current.close()
      document.documentElement.style.removeProperty(gapProperty)
      setOpened(false)
      setFocused(null)
      setConfirmId(null)
      trigger.current?.focus({ preventScroll: true })
    }
    window.addEventListener('popstate', onHistory)
    return () => {
      window.removeEventListener('popstate', onHistory)
      document.documentElement.style.removeProperty(gapProperty)
    }
  }, [])

  function open(frame: HTMLButtonElement) {
    const dialog = activeDialog.current
    if (!dialog || dialog.open) return
    trigger.current = frame
    lastOpened.current = null
    setFocused(null)
    setConfirmId(null)
    setUploadDay(dayDate)
    if (!operation.current) setDrafts([])
    setError(null)
    setSuccess(null)
    // Preserve the classic scrollbar’s space without changing viewport units
    // (root scrollbar-gutter would resize the vw-based ticket and page gutters).
    const scrollbar = Math.max(0, window.innerWidth - document.documentElement.clientWidth)
    const existingPadding = getComputedStyle(document.body).paddingInlineEnd || '0px'
    document.documentElement.style.setProperty(gapProperty, 'calc(' + existingPadding + ' + ' + scrollbar + 'px)')
    dialog.showModal()
    try {
      // Same URL keeps the hash route intact; Android/Browser Back closes the overlay.
      historyToken.current = historyId + ':' + ++historySequence.current
      history.pushState({ ...history.state, [stateKey]: historyToken.current }, '')
      ownHistory.current = true
    } catch { /* The visible close control and native Escape still work. */ }
    setOpened(true)
    closeButton.current?.focus({ preventScroll: true })
  }

  function focusAt(index: number) {
    const next = displayed[index]
    if (!next) return
    lastOpened.current = next.id
    setConfirmId(null)
    setFocused(next.id)
    window.requestAnimationFrame(() => focusFrame.current?.focus({ preventScroll: true }))
  }

  function move(distance: number) {
    if (focusIndex < 0 || displayed.length < 2) return
    const next = (focusIndex + distance + displayed.length) % displayed.length
    setConfirmId(null)
    setFocused(displayed[next].id)
    lastOpened.current = displayed[next].id
  }

  function backToGrid() {
    setFocused(null)
    setConfirmId(null)
    window.requestAnimationFrame(() => {
      const previous = lastOpened.current ? gridButton.current.get(lastOpened.current) : undefined
      ;(previous ?? closeButton.current)?.focus()
    })
  }

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (focusPhoto && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return
      event.preventDefault()
      move(event.key === 'ArrowRight' ? 1 : -1)
    }
  }

  async function perform(action: () => Promise<void>, status?: string) {
    if (operation.current) return false
    operation.current = true
    setPending(true)
    setError(null)
    setSuccess(null)
    try {
      if (!navigator.onLine && !demo) throw new Error('offline')
      await action()
      setSuccess(status ?? null)
      return true
    } catch (failure) {
      setError(failure || new Error('failed'))
      return false
    } finally {
      operation.current = false
      setPending(false)
      setProgress(null)
    }
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.currentTarget.files ?? [])]
    event.currentTarget.value = ''
    if (!files.length || !onUpload || disabled || operation.current) return
    setDrafts(files.map(file => ({ file, caption: null })))
    setError(null)
    setSuccess(null)
  }

  async function upload() {
    if (!drafts.length || !onUpload || disabled || operation.current) return
    const destination = uploadDay || dayDate
    const selection = drafts.map(draft => ({ ...draft, caption: draft.caption?.trim() || null }))
    let completed = 0
    setProgress({ done: 0, total: selection.length, phase: 'checking' })
    const ok = await perform(() => onUpload(selection, destination, status => {
      completed = status.done
      setProgress(status)
    }), destination)
    if (ok) setDrafts([])
    else if (completed > 0) setDrafts(current => current.slice(completed))
  }

  function mayRemove(photo: PhotoView) {
    return !demo && onDelete && (photo.uploader_member_id === memberId || creatorMemberId === memberId)
  }

  function actions(photo: PhotoView, index: number) {
    const position = ' ' + (index + 1)
    return <div className="trip-photo-actions">
      {demo && photo.url && <a className="trip-photo-download" href={photo.url} download={downloadName(photo, index, number)}
        aria-label={l.download + position}>{l.download}</a>}
      {onDownload && !demo && <button type="button" onClick={() => void perform(() => onDownload(photo, downloadName(photo, index, number)))}
        aria-label={l.download + position} disabled={disabled || !photo.url}>{l.download}</button>}
      {mayRemove(photo) && onDelete && <button type="button" onClick={() => setConfirmId(photo.id)}
        aria-label={l.delete + position} disabled={disabled}>{l.delete}</button>}
      {confirmId === photo.id && mayRemove(photo) && onDelete && <div role="group" aria-label={l.asking} className="trip-photo-confirm">
        <p>{l.asking}</p>
        <button type="button" disabled={disabled} onClick={() => setConfirmId(null)}>{l.cancel}</button>
        <button type="button" className="trip-photo-danger" disabled={disabled} onClick={async () => {
          if (await perform(() => onDelete(photo), 'deleted')) {
            setConfirmId(null)
            if (focused === photo.id) backToGrid()
          }
        }}>{l.confirm}</button>
      </div>}
    </div>
  }

  return <>
    <section className="photo-slots trip-photo-wall" aria-label={t('photos')}>
      {slots.map(index => {
        const photo = frames[index]
        const captionId = historyId + '-caption-' + index
        return <button className="trip-photo-frame" key={index} type="button"
          aria-label={l.openDayGallery + ' ' + (index + 1)} aria-describedby={photo?.caption ? captionId : undefined}
          data-photo-frame={photo?.id ?? ''} aria-haspopup="dialog" onClick={event => open(event.currentTarget)}>
          {photo?.url ? <img src={photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
            : <Icon name="scraps" />}
          {photo?.caption && <span className="trip-photo-frame-caption" id={captionId}>{photo.caption}</span>}
        </button>
      })}
    </section>
    <dialog className="trip-photo-dialog" ref={activeDialog} aria-label={l.gallery} aria-modal="true"
      onCancel={event => { event.preventDefault(); close() }} onKeyDown={keyboard}>
      <div className="trip-photo-dialog-body">
        <header className="trip-photo-dialog-header">
          <div><h2>{l.gallery}</h2>{number && <p>{datedLabel(number, language)} · {dayDate}</p>}</div>
          <button type="button" ref={closeButton} className="trip-photo-close" onClick={close}
            aria-label={l.close}><span aria-hidden="true">×</span></button>
        </header>
        {opened && <>
          {!focusPhoto && <div className="trip-photo-upload">
            <p>{demo && onUpload ? l.preview : l.privacy}</p>
            {demo && !onUpload ? <div className="trip-photo-demo">
              <button type="button" disabled>{l.library}</button><p>{l.demo}</p>
            </div>
              : onUpload && <div className="trip-photo-uploader">
                <label>{l.uploadDay}<select value={uploadDay} onChange={event => setUploadDay(event.target.value)}
                  disabled={disabled || unavailable}>
                  {days.length ? days.map(day => <option value={day.date} key={day.date}>{datedLabel(day.day, language)} · {day.date}</option>)
                    : <option value={dayDate}>{dayDate}</option>}
                </select></label>
                {needsDriveReconnect && onReconnectDrive && <div className="trip-photo-demo">
                  <p>{t('driveReconnectHint')}</p>
                  <button type="button" onClick={() => void onReconnectDrive()} disabled={disabled}>{t('driveReconnect')}</button>
                </div>}
                <div className="trip-photo-upload-buttons">
                  <button type="button" onClick={() => library.current?.click()} disabled={disabled || unavailable}>{l.library}</button>
                  <button type="button" onClick={() => camera.current?.click()} disabled={disabled || unavailable}>{l.camera}</button>
                </div>
                <input ref={library} type="file" hidden accept={ORIGINAL_PHOTO_ACCEPT} multiple aria-label={l.libraryInput} onChange={selectFiles} />
                <input ref={camera} type="file" hidden accept={ORIGINAL_PHOTO_ACCEPT} capture="environment" aria-label={l.cameraInput} onChange={selectFiles} />
                {drafts.length > 0 && <form className="trip-photo-caption-form" onSubmit={event => {
                  event.preventDefault()
                  void upload()
                }}>
                  <ul>{drafts.map(({ file, caption }, index) =>
                    <li key={index}><label><span>{file.name}</span>
                      {l.caption}
                      <input type="text" aria-label={l.captionFor(file.name)} maxLength={PHOTO_CAPTION_LIMIT}
                        placeholder={l.captionHint} value={caption ?? ''} disabled={disabled}
                        onChange={event => {
                          const text = event.currentTarget.value
                          setDrafts(current => current.map((draft, i) => i === index ? { ...draft, caption: text } : draft))
                        }} />
                    </label></li>)}</ul>
                  <div className="trip-photo-upload-buttons">
                    <button type="button" disabled={disabled} onClick={() => { setDrafts([]); setError(null) }}>{l.cancel}</button>
                    <button type="submit" disabled={disabled || unavailable}>{l.upload}</button>
                  </div>
                </form>}
              </div>}
          </div>}
          {progress && <div className="trip-photo-progress" role="status">
            <span>{l[progress.phase]} · {progress.done} / {progress.total}</span>
            <progress aria-label={l[progress.phase]} max={progress.total} value={progress.done} />
          </div>}
          {error !== null && <p className="trip-photo-error" role="alert">{findError(error, l)}</p>}
          {success && <p role="status">{success === 'deleted' ? l.removed : (demo ? l.previewSaved : l.uploaded) + ' ' + success}</p>}
          {unavailable && <p role="status">{l.unavailable}</p>}
          {focusPhoto ? <section className="trip-photo-focus">
            <div className="trip-photo-focus-nav">
              <button type="button" onClick={backToGrid}>{l.back}</button>
              <button type="button" onClick={() => move(-1)} aria-label={l.prev} disabled={displayed.length < 2}>←</button>
              <span aria-live="polite">{focusIndex + 1} / {displayed.length}</span>
              <button type="button" onClick={() => move(1)} aria-label={l.next} disabled={displayed.length < 2}>→</button>
            </div>
            <div className="trip-photo-focus-image" ref={focusFrame} tabIndex={-1}
              onTouchStart={event => {
                const point = event.touches[0]
                touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null
              }} onTouchEnd={event => {
                const from = touch.current, to = event.changedTouches[0]
                touch.current = null
                if (!from || !to) return
                const delta = to.clientX - from.x
                if (Math.abs(delta) >= 44 && Math.abs(to.clientY - from.y) < Math.abs(delta) / 1.5) move(delta < 0 ? 1 : -1)
              }} onTouchCancel={() => { touch.current = null }}>
              {focusPhoto.url ? <img src={focusPhoto.url} alt={l.photo + ' ' + (focusIndex + 1)} referrerPolicy="no-referrer" draggable={false} />
                : <p>{l.missing}</p>}
            </div>
            {focusPhoto.caption && <p className="trip-photo-caption">{focusPhoto.caption}</p>}
            <p className="trip-photo-uploader-name">{l.uploader}: {name(focusPhoto)}</p>
            {actions(focusPhoto, focusIndex)}
          </section> : displayed.length ? <ul className="trip-photo-grid">
            {displayed.map((photo, index) => <li key={photo.id}>
              <button className="trip-photo-thumbnail" type="button" onClick={() => focusAt(index)}
                aria-label={l.openPhoto + ' ' + (index + 1)} ref={element => {
                  if (element) gridButton.current.set(photo.id, element)
                  else gridButton.current.delete(photo.id)
                }}>
                {photo.url ? <img src={photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
                  : <span>{l.missing}</span>}
              </button>
              <p className="trip-photo-uploader-name"><span>{l.uploader}: </span><span>{name(photo)}</span></p>
              {actions(photo, index)}
            </li>)}
          </ul> : !unavailable && <p className="trip-photo-empty">{busy ? l.working : l.empty}</p>}
        </>}
      </div>
    </dialog>
  </>
}

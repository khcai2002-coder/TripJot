export type PhotoRecord = {
  id: string
  group_id: string
  day_date: string
  uploader_member_id: string
  storage_path: string
  drive_file_id?: string
  width: number
  height: number
  created_at: string
  caption?: string | null
}

export type PhotoView = PhotoRecord & { url: string | null }
export type NewPhoto = Omit<PhotoRecord, 'created_at'>
export type PhotoUploadProgress = { done: number; total: number; phase: 'checking' | 'uploading' }
export type PhotoGroup = {
  groupId: string
  memberId: string
  creatorMemberId: string | null
  members: readonly { id: string; display_name: string }[]
}

export const PHOTO_CAPTION_LIMIT = 80
export type PhotoDraft = { file: File; caption: string | null }

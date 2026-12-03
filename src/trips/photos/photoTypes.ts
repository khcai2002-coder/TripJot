export type PhotoRecord = {
  id: string
  group_id: string
  day_date: string
  uploader_member_id: string
  storage_path: string
  width: number
  height: number
  created_at: string
}

export type PhotoView = PhotoRecord & { url: string | null }
export type NewPhoto = Omit<PhotoRecord, 'created_at'>
export type PhotoUploadProgress = { done: number; total: number; phase: 'compressing' | 'uploading' }
export type PhotoGroup = {
  groupId: string
  memberId: string
  creatorMemberId: string | null
  members: readonly { id: string; display_name: string }[]
}

import { clearAccessToken, getAccessToken } from '../../firebase'

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files'
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'
const ROOT_FOLDER_NAME = 'TripMate Photos'

const folderCache = new Map<string, string>()
const blobUrlCache = new Map<string, string>()

export class DriveAuthError extends Error {
  code = 'drive_auth'
  constructor(message = 'drive_auth') {
    super(message)
  }
}

function requireDriveToken(): string {
  const token = getAccessToken()
  if (!token) throw new DriveAuthError('drive_auth')
  return token
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = requireDriveToken()
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(url, { ...init, headers })
  if (response.status === 401) {
    clearAccessToken()
    throw new DriveAuthError('drive_auth')
  }
  return response
}

async function findOrCreateFolder(name: string, parentId?: string): Promise<string> {
  const cacheKey = `${parentId ?? 'root'}:${name}`
  const existing = folderCache.get(cacheKey)
  if (existing) return existing

  const escaped = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  const clauses = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${escaped}'`,
    `trashed = false`,
  ]
  if (parentId) clauses.push(`'${parentId}' in parents`)

  const query = encodeURIComponent(clauses.join(' and '))
  const searchRes = await driveFetch(`${DRIVE_FILES_API}?q=${query}&fields=files(id)&pageSize=1`)
  if (!searchRes.ok) {
    throw new Error(`Drive folder search failed (${searchRes.status})`)
  }
  const searchJson = (await searchRes.json()) as { files?: { id: string }[] }
  if (searchJson.files?.[0]?.id) {
    folderCache.set(cacheKey, searchJson.files[0].id)
    return searchJson.files[0].id
  }

  const createRes = await driveFetch(`${DRIVE_FILES_API}?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  })
  if (!createRes.ok) {
    throw new Error(`Drive folder creation failed (${createRes.status})`)
  }
  const created = (await createRes.json()) as { id: string }
  folderCache.set(cacheKey, created.id)
  return created.id
}

async function ensureGroupFolder(groupId: string): Promise<string> {
  const rootId = await findOrCreateFolder(ROOT_FOLDER_NAME)
  return findOrCreateFolder(`TripMate-${groupId.slice(0, 12)}`, rootId)
}

export async function uploadPhotoToDrive(
  groupId: string,
  filename: string,
  blob: Blob,
  contentType: string,
): Promise<{ fileId: string }> {
  const folderId = await ensureGroupFolder(groupId)
  const metadata = {
    name: filename,
    mimeType: contentType,
    parents: [folderId],
  }

  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('file', blob, filename)

  const res = await driveFetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) {
    if (res.status === 403 || res.status === 507) throw new Error('quota')
    throw new Error(`Drive upload failed (${res.status})`)
  }
  const data = (await res.json()) as { id?: string }
  if (!data.id) throw new Error('Drive upload returned no file id')

  // Allow link-only reading so other trip members can view/download this trip photo.
  try {
    await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(data.id)}/permissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
        allowFileDiscovery: false,
      }),
    })
  } catch {
    // Uploader can still view their own file via Bearer token even if link sharing is restricted by Workspace admin.
  }

  return { fileId: data.id }
}

export async function resolveDrivePhotoUrl(fileId: string): Promise<string | null> {
  if (!fileId) return null
  const cached = blobUrlCache.get(fileId)
  if (cached) return cached

  const token = getAccessToken()
  if (token) {
    try {
      const response = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.ok) {
        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        blobUrlCache.set(fileId, url)
        return url
      }
      if (response.status === 401) clearAccessToken()
    } catch {
      // Fall through to Drive thumbnail URL below.
    }
  }
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`
}

export async function downloadDrivePhoto(fileId: string, filename: string): Promise<void> {
  const token = getAccessToken()
  if (token) {
    const response = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (response.ok) {
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = filename
      link.rel = 'noopener'
      document.body.append(link)
      try { link.click() } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
      }
      return
    }
    if (response.status === 401) clearAccessToken()
  }

  const link = document.createElement('a')
  link.href = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  try { link.click() } finally { link.remove() }
}

export async function deleteDrivePhoto(fileId: string): Promise<void> {
  if (!fileId) return
  const token = getAccessToken()
  if (!token) return
  try {
    const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.status === 401) clearAccessToken()
  } catch {
    // Best-effort cleanup; Firestore record removal still proceeds cleanly.
  } finally {
    const existing = blobUrlCache.get(fileId)
    if (existing) {
      URL.revokeObjectURL(existing)
      blobUrlCache.delete(fileId)
    }
  }
}

export function clearDriveCaches(): void {
  folderCache.clear()
  for (const url of blobUrlCache.values()) URL.revokeObjectURL(url)
  blobUrlCache.clear()
}

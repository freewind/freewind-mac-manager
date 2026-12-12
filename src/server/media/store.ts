import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { CACHE_DATABASE_FILE, SETTINGS_DATABASE_FILE } from "@server/env"
import type { MediaFolder, MediaItem } from "@shared/api-contract"
import type { MediaKind } from "@shared/media"

const UNIFIED_FOLDER_KIND = "all"

const SETTINGS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS media_folder (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    path TEXT NOT NULL,
    label TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(kind, path)
  );
  CREATE INDEX IF NOT EXISTS idx_media_folder_kind
    ON media_folder (kind, created_at, id);
`

const CACHE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS media_item (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    path TEXT NOT NULL,
    name TEXT NOT NULL,
    ext TEXT NOT NULL,
    size INTEGER NOT NULL,
    mtime_ms INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    duration_sec REAL,
    scanned_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_media_item_kind
    ON media_item (kind, mtime_ms DESC, name ASC);
`

type FolderRow = {
  id: string
  kind: string
  path: string
  label: string
  created_at: number
}

type ItemRow = {
  id: string
  kind: string
  folder_id: string
  path: string
  name: string
  ext: string
  size: number
  mtime_ms: number
  width: number | null
  height: number | null
  duration_sec: number | null
  scanned_at: number
}

const toFolder = (row: FolderRow): MediaFolder => ({
  id: row.id,
  path: row.path,
  label: row.label,
  createdAt: row.created_at,
})

const toItem = (row: ItemRow): MediaItem => ({
  id: row.id,
  kind: row.kind as MediaKind,
  folderId: row.folder_id,
  path: row.path,
  name: row.name,
  ext: row.ext,
  size: row.size,
  mtimeMs: row.mtime_ms,
  width: row.width,
  height: row.height,
  durationSec: row.duration_sec,
})

export class MediaStore {
  private readonly settingsDb: DatabaseSync
  private readonly cacheDb: DatabaseSync

  constructor(
    settingsDbPath: string = SETTINGS_DATABASE_FILE,
    cacheDbPath: string = CACHE_DATABASE_FILE
  ) {
    mkdirSync(path.dirname(settingsDbPath), { recursive: true })
    mkdirSync(path.dirname(cacheDbPath), { recursive: true })
    this.settingsDb = new DatabaseSync(settingsDbPath)
    this.settingsDb.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")
    this.settingsDb.exec(SETTINGS_SCHEMA)

    this.cacheDb = new DatabaseSync(cacheDbPath)
    this.cacheDb.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")
    this.cacheDb.exec(CACHE_SCHEMA)

    this.migrateLegacyFolders()
  }

  /** 将历史按 photos/videos/music 拆分的目录配置平滑合并为统一媒体库目录。 */
  private migrateLegacyFolders(): void {
    const legacyRows = this.settingsDb
      .prepare(
        "SELECT id, kind, path, label, created_at FROM media_folder WHERE kind != ? ORDER BY created_at ASC, id ASC"
      )
      .all(UNIFIED_FOLDER_KIND) as FolderRow[]
    if (legacyRows.length === 0) return

    const existingUnified = this.settingsDb
      .prepare(
        "SELECT id, kind, path, label, created_at FROM media_folder WHERE kind = ?"
      )
      .all(UNIFIED_FOLDER_KIND) as FolderRow[]
    const canonicalByPath = new Map<string, string>()
    for (const row of existingUnified) {
      canonicalByPath.set(row.path, row.id)
    }

    const deleteFolderStmt = this.settingsDb.prepare(
      "DELETE FROM media_folder WHERE id = ?"
    )
    const promoteFolderStmt = this.settingsDb.prepare(
      "UPDATE media_folder SET kind = ? WHERE id = ?"
    )
    const rebindItemsStmt = this.cacheDb.prepare(
      "UPDATE media_item SET folder_id = ? WHERE folder_id = ?"
    )

    this.settingsDb.exec("BEGIN")
    this.cacheDb.exec("BEGIN")
    try {
      for (const row of legacyRows) {
        const existingId = canonicalByPath.get(row.path)
        if (existingId) {
          rebindItemsStmt.run(existingId, row.id)
          deleteFolderStmt.run(row.id)
        } else {
          canonicalByPath.set(row.path, row.id)
          promoteFolderStmt.run(UNIFIED_FOLDER_KIND, row.id)
        }
      }
      this.cacheDb.exec("COMMIT")
      this.settingsDb.exec("COMMIT")
    } catch (error) {
      this.cacheDb.exec("ROLLBACK")
      this.settingsDb.exec("ROLLBACK")
      throw error
    }
  }

  close(): void {
    this.settingsDb.close()
    this.cacheDb.close()
  }

  listFolders(): MediaFolder[] {
    const rows = this.settingsDb
      .prepare(
        "SELECT id, kind, path, label, created_at FROM media_folder WHERE kind = ? ORDER BY created_at ASC, id ASC"
      )
      .all(UNIFIED_FOLDER_KIND) as FolderRow[]
    return rows.map(toFolder)
  }

  getFolder(folderId: string): MediaFolder | null {
    const row = this.settingsDb
      .prepare(
        "SELECT id, kind, path, label, created_at FROM media_folder WHERE kind = ? AND id = ?"
      )
      .get(UNIFIED_FOLDER_KIND, folderId) as FolderRow | undefined
    return row ? toFolder(row) : null
  }

  findFolderByPath(resolvedPath: string): MediaFolder | null {
    const row = this.settingsDb
      .prepare(
        "SELECT id, kind, path, label, created_at FROM media_folder WHERE kind = ? AND path = ?"
      )
      .get(UNIFIED_FOLDER_KIND, resolvedPath) as FolderRow | undefined
    return row ? toFolder(row) : null
  }

  addFolder(resolvedPath: string, label: string): MediaFolder {
    const folder: MediaFolder = {
      id: randomUUID(),
      path: resolvedPath,
      label,
      createdAt: Date.now(),
    }
    this.settingsDb
      .prepare(
        "INSERT INTO media_folder (id, kind, path, label, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(
        folder.id,
        UNIFIED_FOLDER_KIND,
        folder.path,
        folder.label,
        folder.createdAt
      )
    return folder
  }

  deleteFolder(folderId: string): boolean {
    const result = this.settingsDb
      .prepare("DELETE FROM media_folder WHERE kind = ? AND id = ?")
      .run(UNIFIED_FOLDER_KIND, folderId)
    if (Number(result.changes) === 0) return false
    this.cacheDb
      .prepare("DELETE FROM media_item WHERE folder_id = ?")
      .run(folderId)
    return true
  }

  listItems(): {
    items: MediaItem[]
    lastScannedAt: number | null
  } {
    const rows = this.cacheDb
      .prepare(
        `SELECT id, kind, folder_id, path, name, ext, size, mtime_ms, width, height, duration_sec, scanned_at
         FROM media_item ORDER BY mtime_ms DESC, name ASC`
      )
      .all() as ItemRow[]
    const lastScannedAt = rows.reduce<number | null>(
      (max, row) =>
        max === null || row.scanned_at > max ? row.scanned_at : max,
      null
    )
    return { items: rows.map(toItem), lastScannedAt }
  }

  getItemById(itemId: string): MediaItem | null {
    const row = this.cacheDb
      .prepare(
        `SELECT id, kind, folder_id, path, name, ext, size, mtime_ms, width, height, duration_sec, scanned_at
         FROM media_item WHERE id = ?`
      )
      .get(itemId) as ItemRow | undefined
    return row ? toItem(row) : null
  }

  getItemsByIds(ids: readonly string[]): MediaItem[] {
    if (ids.length === 0) return []
    const placeholders = ids.map(() => "?").join(", ")
    const rows = this.cacheDb
      .prepare(
        `SELECT id, kind, folder_id, path, name, ext, size, mtime_ms, width, height, duration_sec, scanned_at
         FROM media_item WHERE id IN (${placeholders})`
      )
      .all(...ids) as ItemRow[]
    return rows.map(toItem)
  }

  replaceAllItems(items: readonly MediaItem[], scannedAt: number): void {
    this.cacheDb.exec("BEGIN")
    try {
      this.cacheDb.prepare("DELETE FROM media_item").run()
      const stmt = this.cacheDb.prepare(
        `INSERT INTO media_item (
          id, kind, folder_id, path, name, ext, size, mtime_ms, width, height, duration_sec, scanned_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      for (const item of items) {
        stmt.run(
          item.id,
          item.kind,
          item.folderId,
          item.path,
          item.name,
          item.ext,
          item.size,
          item.mtimeMs,
          item.width,
          item.height,
          item.durationSec,
          scannedAt
        )
      }
      this.cacheDb.exec("COMMIT")
    } catch (error) {
      this.cacheDb.exec("ROLLBACK")
      throw error
    }
  }

  upsertItem(item: MediaItem, scannedAt: number): void {
    this.cacheDb
      .prepare(
        `INSERT OR REPLACE INTO media_item (
          id, kind, folder_id, path, name, ext, size, mtime_ms, width, height, duration_sec, scanned_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        item.kind,
        item.folderId,
        item.path,
        item.name,
        item.ext,
        item.size,
        item.mtimeMs,
        item.width,
        item.height,
        item.durationSec,
        scannedAt
      )
  }

  deleteItemsByIds(ids: readonly string[]): void {
    if (ids.length === 0) return
    const placeholders = ids.map(() => "?").join(", ")
    this.cacheDb
      .prepare(`DELETE FROM media_item WHERE id IN (${placeholders})`)
      .run(...ids)
  }
}

let sharedMediaStore: MediaStore | null = null

export const getMediaStore = (): MediaStore => {
  sharedMediaStore ??= new MediaStore()
  return sharedMediaStore
}

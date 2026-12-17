import { DataError, emptyData, migrate, type AppData } from './schema'

export interface StorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const STORAGE_KEY = 'health-quest:data'
/** GUT QUEST（v1）時代のキー。見つかれば移行する */
export const LEGACY_KEY = 'gut-quest:data'

export function loadData(storage: StorageAdapter): { data: AppData; warning?: string } {
  const raw = storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_KEY)
  if (!raw) return { data: emptyData() }
  try {
    return { data: migrate(JSON.parse(raw)) }
  } catch (e) {
    // 壊れたデータは消さずに退避する
    storage.setItem(`${STORAGE_KEY}:corrupt:${Date.now()}`, raw)
    return { data: emptyData(), warning: `保存データを読み込めませんでした（${(e as Error).message}）。元のデータは退避しました。` }
  }
}

export function saveData(storage: StorageAdapter, data: AppData): void {
  const next = { ...data, meta: { ...data.meta, updatedAt: new Date().toISOString() } }
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
}

export function exportJson(data: AppData): string {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)
}

export function importJson(text: string): AppData {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new DataError('JSONとして読み取れません')
  }
  return migrate(parsed)
}

export function memoryStorage(): StorageAdapter & { dump(): Record<string, string> } {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}

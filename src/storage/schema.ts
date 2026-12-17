import { DEFAULT_GOALS, type AllGoals } from '../domain/config'
import { validateTemplates, type MealTemplate } from '../domain/quick'
import type { DailyLog, HabitDef, Meal, SleepLog, Workout } from '../domain/types'

export const SCHEMA_VERSION = 2

export interface Settings {
  goals: AllGoals
  theme: 'system' | 'light' | 'dark'
  habits: HabitDef[]
}

export interface DaySummaryCache {
  overall: number | null
  points: number
  scores: Record<string, number | null>
}

export interface AppData {
  schemaVersion: typeof SCHEMA_VERSION
  meals: Meal[]
  sleep: SleepLog[]
  workouts: Workout[]
  daily: Record<string, DailyLog>
  settings: Settings
  /** いつもの食事（ワンタップ記録用のテンプレート） */
  templates: MealTemplate[]
  /** 図鑑: 食品ID → 初登録日・確認済みフラグ（NEW表示用） */
  dex: Record<string, { firstSeen: string; seen: boolean }>
  /** 実績: ID → 解除日 */
  achievements: Record<string, string>
  /** 日別スコアのキャッシュ（再計算可能。表示とエクスポート用） */
  dailySummaries: Record<string, DaySummaryCache>
  meta: { createdAt: string; updatedAt: string; app: 'HEALTH QUEST' }
}

export const DEFAULT_HABITS: HabitDef[] = [
  { id: 'morning-light', label: '朝の光を浴びた', active: true },
  { id: 'stretch', label: 'ストレッチ・体を動かす休憩', active: true },
  { id: 'screen-off', label: '寝る前の画面時間を控えた', active: true },
  { id: 'no-alcohol', label: '休肝日', active: false },
]

export function defaultSettings(): Settings {
  return { goals: structuredClone(DEFAULT_GOALS), theme: 'system', habits: structuredClone(DEFAULT_HABITS) }
}

export function emptyData(now = new Date()): AppData {
  const ts = now.toISOString()
  return {
    schemaVersion: SCHEMA_VERSION,
    meals: [],
    sleep: [],
    workouts: [],
    daily: {},
    templates: [],
    settings: defaultSettings(),
    dex: {},
    achievements: {},
    dailySummaries: {},
    meta: { createdAt: ts, updatedAt: ts, app: 'HEALTH QUEST' },
  }
}

/** 既定値に不足キーを補う（目標値が増えても古いデータが壊れないように） */
function mergeDefaults<T>(def: T, val: unknown): T {
  if (Array.isArray(def)) return (Array.isArray(val) ? val : def) as T
  if (def && typeof def === 'object') {
    const out: Record<string, unknown> = {}
    const v = (val && typeof val === 'object' ? val : {}) as Record<string, unknown>
    for (const k of Object.keys(def as object)) out[k] = mergeDefaults((def as Record<string, unknown>)[k], v[k])
    return out as T
  }
  if (typeof def === 'number') return (typeof val === 'number' && Number.isFinite(val) ? val : def) as T
  if (typeof def === 'string') return (typeof val === 'string' ? val : def) as T
  return (val ?? def) as T
}

export class DataError extends Error {}

const isStr = (v: unknown): v is string => typeof v === 'string'
const isDate = (v: unknown) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v)

function validateMeals(meals: unknown): Meal[] {
  if (!Array.isArray(meals)) throw new DataError('meals が配列ではありません')
  return meals.map((m, i) => {
    if (!m || !isStr(m.id) || !isDate(m.date) || !Array.isArray(m.items)) throw new DataError(`食事データ ${i + 1} 件目の形式が不正です`)
    if (!['breakfast', 'lunch', 'dinner', 'snack'].includes(m.mealType)) throw new DataError(`食事データ ${i + 1} 件目の食事区分が不正です`)
    for (const it of m.items) {
      if (!it || !isStr(it.id) || !isStr(it.name)) throw new DataError(`食事データ ${i + 1} 件目の食材の形式が不正です`)
      if (it.grams != null && (typeof it.grams !== 'number' || it.grams < 0)) throw new DataError(`食材「${it.name}」の重量が不正です`)
    }
    return m as Meal
  })
}

/**
 * 旧形式からの移行。
 *  v1 = GUT QUEST（食事・腸活のみ）: { schemaVersion:1, meals, settings:{goals, balanceTargets, theme}, dex, achievements, dailySummaries }
 */
export function migrate(input: unknown): AppData {
  if (!input || typeof input !== 'object') throw new DataError('データがオブジェクトではありません')
  const d = input as Record<string, unknown>
  const version = d.schemaVersion
  if (typeof version !== 'number') throw new DataError('schemaVersion がありません')
  if (version > SCHEMA_VERSION) throw new DataError(`新しいバージョン（${version}）のデータです。アプリを更新してください`)

  let v2: Record<string, unknown> = d
  if (version === 1) {
    const s = (d.settings ?? {}) as Record<string, unknown>
    v2 = {
      ...d,
      schemaVersion: 2,
      sleep: [],
      workouts: [],
      daily: {},
      settings: {
        theme: s.theme,
        habits: DEFAULT_HABITS,
        goals: { ...DEFAULT_GOALS, gut: s.goals ?? DEFAULT_GOALS.gut, balanceTargets: s.balanceTargets ?? DEFAULT_GOALS.balanceTargets },
      },
      meta: { createdAt: (d.createdAt as string) ?? new Date().toISOString(), updatedAt: new Date().toISOString(), app: 'HEALTH QUEST' },
    }
  }
  const base = emptyData()
  const out: AppData = {
    schemaVersion: SCHEMA_VERSION,
    meals: validateMeals(v2.meals ?? []),
    sleep: Array.isArray(v2.sleep) ? (v2.sleep as SleepLog[]).filter((s) => s && isDate(s.date) && isStr(s.bedTime) && isStr(s.wakeTime)) : [],
    workouts: Array.isArray(v2.workouts) ? (v2.workouts as Workout[]).filter((w) => w && isDate(w.date)).map((w) => ({ ...w, strength: w.strength ?? [], cardio: w.cardio ?? [] })) : [],
    daily: v2.daily && typeof v2.daily === 'object' ? (v2.daily as Record<string, DailyLog>) : {},
    templates: validateTemplates(v2.templates),
    settings: mergeDefaults(base.settings, v2.settings),
    dex: (v2.dex as AppData['dex']) ?? {},
    achievements: (v2.achievements as AppData['achievements']) ?? {},
    dailySummaries: (v2.dailySummaries as AppData['dailySummaries']) ?? {},
    meta: mergeDefaults(base.meta, v2.meta),
  }
  if (!['system', 'light', 'dark'].includes(out.settings.theme)) out.settings.theme = 'system'
  return out
}

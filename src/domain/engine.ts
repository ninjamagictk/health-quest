import { getFood } from './foodDb'
import { levelFromXp, POINTS, STATUS_ORDER, type StatusId } from './config'
import { addDays, rangeKeys, weekStart } from './dates'
import { computeGutDay, plantKindsInRange, type GutDayResult } from './gut'
import {
  evaluateActivity, evaluateLifestyle, evaluateNutrition, evaluateSleep, evaluateStrength,
  sleepMinutes, strengthDates, type StatusResult,
} from './health'
import type { DailyLog } from './types'
import type { AppData } from '../storage/schema'

export interface DayResult {
  date: string
  gut: GutDayResult
  statuses: Record<StatusId, StatusResult>
  /** 記録のあるステータスだけの平均（参考値） */
  overall: number | null
  points: number
  recorded: boolean
}

export interface ChallengeProgress {
  id: string
  label: string
  status: StatusId
  value: number
  target: number
  unit: string
  done: boolean
  reward: number
  note?: string
}

export interface DexEntry {
  foodId: string
  name: string
  dexCategory: string
  category: string
  fermented: boolean
  count: number
  firstDate: string
  lastDate: string
  points: number
  isNew: boolean
}

export interface GameState {
  totalXp: number
  level: ReturnType<typeof levelFromXp>
  statusXp: Record<StatusId, number>
  statusLevel: Record<StatusId, ReturnType<typeof levelFromXp>>
  streak: { current: number; best: number; recordedToday: boolean }
  weekChallenges: ChallengeProgress[]
  challengeXp: number
  dex: DexEntry[]
  achievements: AchievementView[]
  newlyUnlocked: string[]
}

export interface AchievementView {
  id: string
  label: string
  description: string
  unlockedAt: string | null
}

export function hasAnyRecord(date: string, data: AppData, daily: Map<string, DailyLog>): boolean {
  if (data.meals.some((m) => m.date === date && m.items.length)) return true
  if (data.sleep.some((s) => s.date === date)) return true
  if (data.workouts.some((w) => w.date === date)) return true
  const d = daily.get(date)
  if (d && (d.steps != null || d.waterMl != null || d.weightKg != null || d.bowel != null || d.restDay || d.dailyActivityMin != null || (d.habits && Object.keys(d.habits).length))) return true
  return false
}

export function computeDay(date: string, data: AppData, daily = new Map(Object.entries(data.daily))): DayResult {
  const goals = data.settings.goals
  const gut = computeGutDay(date, data.meals, goals)
  const gutStatus: StatusResult = {
    id: 'gut',
    score: gut.overall,
    points: gut.points,
    headline: gut.recorded ? `植物 ${gut.plantKeys.length}種・繊維 ${gut.fiberG}g` : '未記録',
    reasons: gut.recorded ? ['食物繊維・食品多様性・発酵食品・全粒穀物・食生活バランスの5項目の平均'] : ['食事の記録がありません'],
    notes: [],
    breakdown: [],
  }
  const statuses: Record<StatusId, StatusResult> = {
    gut: gutStatus,
    nutrition: evaluateNutrition(gut, goals),
    sleep: evaluateSleep(date, data.sleep, goals),
    strength: evaluateStrength(date, data.workouts, daily, goals),
    activity: evaluateActivity(date, data.workouts, daily, goals),
    lifestyle: evaluateLifestyle(date, daily, data.settings.habits, goals),
  }
  const scores = STATUS_ORDER.map((s) => statuses[s].score).filter((s): s is number => s != null)
  return {
    date,
    gut,
    statuses,
    overall: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    points: STATUS_ORDER.reduce((a, s) => a + statuses[s].points, 0),
    recorded: hasAnyRecord(date, data, daily),
  }
}

export function firstRecordDate(data: AppData): string | null {
  const dates = [
    ...data.meals.map((m) => m.date),
    ...data.sleep.map((s) => s.date),
    ...data.workouts.map((w) => w.date),
    ...Object.keys(data.daily),
  ].sort()
  return dates[0] ?? null
}

/** first..today の全日を計算（未来の日付の記録もあれば含める） */
export function computeAllDays(data: AppData, today: string): Map<string, DayResult> {
  const first = firstRecordDate(data)
  const out = new Map<string, DayResult>()
  if (!first) return out
  const lastRecord = [today, ...data.meals.map((m) => m.date), ...data.sleep.map((s) => s.date), ...data.workouts.map((w) => w.date)].sort().pop()!
  const daily = new Map(Object.entries(data.daily))
  for (const d of rangeKeys(first < today ? first : today, lastRecord)) out.set(d, computeDay(d, data, daily))
  return out
}

// ───────── 週間チャレンジ ─────────
export function weeklyChallenges(data: AppData, days: Map<string, DayResult>, anyDate: string): ChallengeProgress[] {
  const ws = weekStart(anyDate)
  const we = addDays(ws, 6)
  const keys = rangeKeys(ws, we)
  const g = data.settings.goals
  const R = POINTS.weeklyChallengeReward
  const dayList = keys.map((k) => days.get(k)).filter((d): d is DayResult => Boolean(d))
  const plants = plantKindsInRange(data.meals, ws, we).length
  const fermDays = dayList.filter((d) => d.gut.fermentedServings > 0).length
  const fiberDays = dayList.filter((d) => d.gut.fiberG >= g.gut.fiberG).length
  const wgDays = dayList.filter((d) => d.gut.wholeGrainEqG > 0).length
  const sleepDays = data.sleep.filter((s) => s.date >= ws && s.date <= we && sleepMinutes(s) >= g.sleep.targetHours * 60)
  const sleepGoalDays = new Set(sleepDays.map((s) => s.date)).size
  const sDates = strengthDates(data.workouts)
  const strengthDays = keys.filter((k) => sDates.has(k)).length
  const stepDays = keys.filter((k) => (data.daily[k]?.steps ?? 0) >= g.activity.steps).length
  const mk = (id: string, label: string, status: StatusId, value: number, target: number, unit: string, note?: string): ChallengeProgress => ({
    id, label, status, value, target, unit, done: value >= target, reward: R, note,
  })
  return [
    mk('plant30', `植物性食品 週${g.gut.plantKindsPerWeek}種類`, 'gut', plants, g.gut.plantKindsPerWeek, '種類', 'ゲーム上の目標で、医学的な必須基準ではありません'),
    mk('ferm5', '発酵食品を週5日', 'gut', fermDays, 5, '日'),
    mk('fiber4', '食物繊維の目標を週4日達成', 'gut', fiberDays, 4, '日'),
    mk('wg3', '全粒穀物を週3日', 'gut', wgDays, 3, '日'),
    mk('sleep5', `${g.sleep.targetHours}時間以上の睡眠を週5日`, 'sleep', sleepGoalDays, 5, '日'),
    mk('strength', `筋トレを週${g.strength.sessionsPerWeek}回`, 'strength', strengthDays, g.strength.sessionsPerWeek, '回', '目標回数を超えても報酬は増えません'),
    mk('steps4', '歩数目標を週4日達成', 'activity', stepDays, 4, '日'),
  ]
}

// ───────── 実績 ─────────
interface AchievementCtx {
  data: AppData
  days: Map<string, DayResult>
  dex: DexEntry[]
  bestStreak: number
  level: number
  completedChallenges: Set<string>
}
const ACHIEVEMENTS: { id: string; label: string; description: string; check: (c: AchievementCtx) => boolean }[] = [
  { id: 'first-meal', label: 'はじめの一皿', description: '食事をはじめて記録', check: (c) => c.data.meals.length > 0 },
  { id: 'first-sleep', label: 'おやすみログ', description: '睡眠をはじめて記録', check: (c) => c.data.sleep.length > 0 },
  { id: 'first-workout', label: 'ファーストセット', description: '運動をはじめて記録', check: (c) => c.data.workouts.length > 0 },
  { id: 'first-rest', label: '休むのも練習', description: '休息日をはじめて記録', check: (c) => Object.values(c.data.daily).some((d) => d.restDay) },
  { id: 'streak-3', label: '3日つづいた', description: '3日連続で何かを記録', check: (c) => c.bestStreak >= 3 },
  { id: 'streak-7', label: '1週間つづいた', description: '7日連続で何かを記録', check: (c) => c.bestStreak >= 7 },
  { id: 'streak-30', label: '習慣になった', description: '30日連続で何かを記録', check: (c) => c.bestStreak >= 30 },
  { id: 'dex-10', label: '図鑑10種', description: '図鑑に10種類の食品を登録', check: (c) => c.dex.length >= 10 },
  { id: 'dex-30', label: '図鑑30種', description: '図鑑に30種類の食品を登録', check: (c) => c.dex.length >= 30 },
  { id: 'dex-60', label: '図鑑60種', description: '図鑑に60種類の食品を登録', check: (c) => c.dex.length >= 60 },
  { id: 'fiber-goal', label: '繊維マスター', description: '食物繊維の目標を1日で達成', check: (c) => [...c.days.values()].some((d) => d.gut.statuses.fiber.achievement >= 1) },
  { id: 'plant-30', label: '30種チャレンジ達成', description: '1週間で植物性食品30種類（ゲーム目標）', check: (c) => c.completedChallenges.has('plant30') },
  { id: 'all-six', label: 'オールラウンダー', description: '1日に6つのステータスすべてを記録', check: (c) => [...c.days.values()].some((d) => STATUS_ORDER.every((s) => d.statuses[s].score != null)) },
  { id: 'lv-5', label: 'レベル5', description: '総合レベル5に到達', check: (c) => c.level >= 5 },
  { id: 'lv-10', label: 'レベル10', description: '総合レベル10に到達', check: (c) => c.level >= 10 },
]

export function computeDex(data: AppData, days: Map<string, DayResult>): DexEntry[] {
  const map = new Map<string, DexEntry>()
  const sorted = [...data.meals].sort((a, b) => a.date.localeCompare(b.date))
  for (const m of sorted) {
    const day = days.get(m.date)
    for (const it of m.items) {
      const f = getFood(it.foodId)
      if (!f) continue
      const e = map.get(f.id) ?? {
        foodId: f.id, name: f.name, dexCategory: f.dexCategory, category: f.category,
        fermented: Boolean(f.fermented || f.components?.some((c) => getFood(c.foodId)?.fermented)),
        count: 0, firstDate: m.date, lastDate: m.date, points: 0,
        isNew: !(data.dex[f.id]?.seen ?? false),
      }
      e.count++
      e.lastDate = m.date > e.lastDate ? m.date : e.lastDate
      e.points += day?.gut.itemPoints[it.id] ?? 0
      map.set(f.id, e)
    }
  }
  return [...map.values()].map((e) => ({ ...e, points: Math.round(e.points) }))
}

export function computeStreak(days: Map<string, DayResult>, today: string) {
  let best = 0
  let run = 0
  let prev: string | null = null
  for (const [d, r] of [...days.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (d > today) break
    if (r.recorded) {
      run = prev && addDays(prev, 1) === d ? run + 1 : 1
      prev = d
      best = Math.max(best, run)
    }
  }
  // 現在の連続: 今日記録がなければ昨日から数える（今日まだ記録していないだけで途切れ扱いにしない）
  const recordedToday = Boolean(days.get(today)?.recorded)
  let cur = 0
  let k = recordedToday ? today : addDays(today, -1)
  while (days.get(k)?.recorded) {
    cur++
    k = addDays(k, -1)
  }
  return { current: cur, best, recordedToday }
}

export function computeGame(data: AppData, days: Map<string, DayResult>, today: string): GameState {
  const statusXp = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<StatusId, number>
  for (const d of days.values()) for (const s of STATUS_ORDER) statusXp[s] += d.statuses[s].points

  // 完了した週のチャレンジ報酬（今週分も達成済みなら付与）
  const weeks = new Set([...days.keys()].map(weekStart))
  let challengeXp = 0
  const completed = new Set<string>()
  for (const ws of weeks) {
    for (const c of weeklyChallenges(data, days, ws)) {
      if (c.done) {
        challengeXp += c.reward
        statusXp[c.status] += c.reward
        completed.add(c.id)
      }
    }
  }
  const totalXp = STATUS_ORDER.reduce((a, s) => a + statusXp[s], 0)
  const level = levelFromXp(totalXp)
  const streak = computeStreak(days, today)
  const dex = computeDex(data, days)

  const ctx: AchievementCtx = { data, days, dex, bestStreak: streak.best, level: level.level, completedChallenges: completed }
  const newlyUnlocked: string[] = []
  const achievements = ACHIEVEMENTS.map((a) => {
    let at = data.achievements[a.id] ?? null
    if (!at && a.check(ctx)) {
      at = today
      newlyUnlocked.push(a.id)
    }
    return { id: a.id, label: a.label, description: a.description, unlockedAt: at }
  })
  return {
    totalXp,
    level,
    statusXp,
    statusLevel: Object.fromEntries(STATUS_ORDER.map((s) => [s, levelFromXp(statusXp[s])])) as GameState['statusLevel'],
    streak,
    weekChallenges: weeklyChallenges(data, days, today),
    challengeXp,
    dex,
    achievements,
    newlyUnlocked,
  }
}

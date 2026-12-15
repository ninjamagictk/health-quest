import { POINTS, type AllGoals, type StatusId } from './config'
import { addDays, minutesBetween, rangeKeys } from './dates'
import type { GutDayResult } from './gut'
import type { DailyLog, HabitDef, SleepLog, Workout } from './types'

export interface StatusResult {
  id: StatusId
  /** 0〜100。記録がない場合は null（0点ではなく「未記録」） */
  score: number | null
  points: number
  headline: string
  reasons: string[]
  /** 注意書き（休養の推奨など）。減点ではない */
  notes: string[]
  breakdown: { label: string; value: string; ratio: number | null }[]
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
const pct = (n: number) => `${Math.round(n * 100)}%`

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return `${h}時間${m ? `${m}分` : ''}`
}

// ───────── 栄養 ─────────
export function evaluateNutrition(gut: GutDayResult, goals: AllGoals): StatusResult {
  const N = goals.nutrition
  const P = POINTS.nutrition
  if (!gut.recorded) {
    return { id: 'nutrition', score: null, points: 0, headline: '未記録', reasons: ['食事の記録がありません'], notes: [], breakdown: [] }
  }
  const v = gut.nutrients.values
  const breakdown: StatusResult['breakdown'] = []
  const comps: number[] = []
  const reasons: string[] = []
  const notes: string[] = []
  const energy = v.energyKcal
  if (energy > 0) {
    const ratio = energy / N.energyKcal
    const s = clamp01(1 - Math.max(0, Math.abs(ratio - 1) - 0.1) / 0.4)
    comps.push(s)
    breakdown.push({ label: 'エネルギー', value: `${Math.round(energy)} / ${N.energyKcal} kcal`, ratio: s })
    const fatPct = (v.fat * 9 * 100) / energy
    const fs = fatPct >= N.fatPctMin && fatPct <= N.fatPctMax ? 1 : clamp01(1 - (fatPct < N.fatPctMin ? N.fatPctMin - fatPct : fatPct - N.fatPctMax) / 15)
    comps.push(fs)
    breakdown.push({ label: '脂質エネルギー比', value: `${Math.round(fatPct)}%（目安 ${N.fatPctMin}〜${N.fatPctMax}%）`, ratio: fs })
    const carbPct = (v.carbohydrate * 4 * 100) / energy
    const cs = carbPct >= N.carbPctMin && carbPct <= N.carbPctMax ? 1 : clamp01(1 - (carbPct < N.carbPctMin ? N.carbPctMin - carbPct : carbPct - N.carbPctMax) / 15)
    comps.push(cs)
    breakdown.push({ label: '炭水化物エネルギー比', value: `${Math.round(carbPct)}%（目安 ${N.carbPctMin}〜${N.carbPctMax}%）`, ratio: cs })
  }
  const ps = clamp01(v.protein / N.proteinG)
  comps.push(ps)
  breakdown.push({ label: 'たんぱく質', value: `${v.protein} / ${N.proteinG} g`, ratio: ps })
  const fis = clamp01(v.fiberTotal / goals.gut.fiberG)
  comps.push(fis)
  breakdown.push({ label: '食物繊維', value: `${v.fiberTotal} / ${goals.gut.fiberG} g`, ratio: fis })
  const ss = v.salt <= N.saltMaxG ? 1 : clamp01(1 - (v.salt - N.saltMaxG) / N.saltMaxG)
  comps.push(ss)
  breakdown.push({ label: '食塩相当量', value: `${v.salt} g（目標 ${N.saltMaxG}g未満）`, ratio: ss })

  const score = Math.round((comps.reduce((a, b) => a + b, 0) / comps.length) * 100)
  const inRange = comps.filter((c) => c >= 0.9).length
  const points = Math.min(P.capPerDay, P.recordBonus + inRange * P.perComponentInRange)
  reasons.push('記録した食事の合計を個人設定の目標と比べた平均です')
  reasons.push('目標を超えた分のポイントはありません。エネルギーは目標の±10%を満点としています')
  if (gut.nutrients.estimated) notes.push('目安量からの換算などの推定値を含みます')
  const unk = gut.nutrients.unknownItems.energyKcal
  if (unk > 0) notes.push(`栄養データのない品目が${unk}件あり、合計に含まれていません`)
  notes.push('記録していない食事がある日は、実際より低く表示されます')
  return { id: 'nutrition', score, points, headline: `${Math.round(energy)} kcal`, reasons, notes, breakdown }
}

// ───────── 睡眠 ─────────
export function sleepMinutes(log: SleepLog): number {
  return minutesBetween(log.bedTime, log.wakeTime)
}

export function evaluateSleep(date: string, logs: SleepLog[], goals: AllGoals): StatusResult {
  const S = goals.sleep
  const P = POINTS.sleep
  const day = logs.filter((l) => l.date === date)
  if (day.length === 0) {
    return { id: 'sleep', score: null, points: 0, headline: '未記録', reasons: ['睡眠の記録がありません'], notes: [], breakdown: [] }
  }
  const total = day.reduce((a, l) => a + Math.max(0, sleepMinutes(l)), 0)
  const hours = total / 60
  const dur =
    hours >= S.targetHours ? 1 : hours >= S.minHours ? 0.7 + (0.3 * (hours - S.minHours)) / Math.max(0.01, S.targetHours - S.minHours) : 0.7 * clamp01(hours / S.minHours)
  const qs = day.map((l) => l.quality).filter((q): q is NonNullable<typeof q> => q != null)
  const q = qs.length ? qs[qs.length - 1] : null
  const qualRatio = q != null ? (q - 1) / 4 : null
  const w = S.qualityWeight
  const score = Math.round((qualRatio == null ? dur : (1 - w) * dur + w * qualRatio) * 100)
  let points: number = P.record
  if (hours >= S.targetHours) points += P.durationGoal
  if (q != null && q >= 4) points += P.qualityGood
  points = Math.min(P.capPerDay, points)
  const notes: string[] = []
  if (hours < S.minHours) notes.push(`睡眠時間が${S.minHours}時間未満でした。無理のない範囲で睡眠時間の確保を`)
  return {
    id: 'sleep',
    score,
    points,
    headline: formatMinutes(total),
    reasons: [
      `睡眠時間 ${formatMinutes(total)} / 目標 ${S.targetHours}時間（${S.minHours}時間以上で一定評価）`,
      q != null ? `自己評価 ${q}/5（評価の重み ${Math.round(w * 100)}%）` : '自己評価は未入力（睡眠時間のみで評価）',
      '目標より長く眠っても追加ポイントはなく、短い睡眠が有利になることもありません',
    ],
    notes,
    breakdown: [
      { label: '睡眠時間', value: formatMinutes(total), ratio: dur },
      { label: '自己評価', value: q != null ? `${q} / 5` : '未入力', ratio: qualRatio },
    ],
  }
}

// ───────── 筋トレ ─────────
export function workoutVolume(w: Workout): number {
  return w.strength.reduce((a, s) => a + (s.weightKg ?? 0) * s.reps * s.sets, 0)
}

export function strengthDates(workouts: Workout[]): Set<string> {
  return new Set(workouts.filter((w) => w.strength.length > 0).map((w) => w.date))
}

export function evaluateStrength(date: string, workouts: Workout[], daily: Map<string, DailyLog>, goals: AllGoals): StatusResult {
  const target = goals.strength.sessionsPerWeek
  const P = POINTS.strength
  const days = rangeKeys(addDays(date, -6), date)
  const sDates = strengthDates(workouts)
  const sessions = days.filter((d) => sDates.has(d)).length
  const restDays = days.filter((d) => daily.get(d)?.restDay && !sDates.has(d)).length
  const anyRecord = sessions > 0 || restDays > 0
  const today = workouts.filter((w) => w.date === date && w.strength.length > 0)
  const isRest = Boolean(daily.get(date)?.restDay) && today.length === 0
  if (!anyRecord) {
    return {
      id: 'strength', score: null, points: 0, headline: '未記録',
      reasons: ['直近7日間に筋トレ・休息日の記録がありません'], notes: [], breakdown: [],
    }
  }
  // 当日のセッションが「直近7日で何回目か」。目標+1回目までポイント対象
  const nth = days.filter((d) => d <= date && sDates.has(d)).length
  let points = 0
  const notes: string[] = []
  if (today.length) points = nth <= target + 1 ? P.session : 0
  else if (isRest) points = P.restDay
  if (today.length && nth > target + 1) notes.push('直近7日の目標回数を超えた分はポイント対象外です。休養も成長の一部です')
  if (sessions >= target + 3) notes.push('トレーニング頻度が高めです。疲労や痛みがあれば休息日を設けましょう')
  const volume = today.reduce((a, w) => a + workoutVolume(w), 0)
  return {
    id: 'strength',
    score: Math.round(clamp01(sessions / target) * 100),
    points: Math.min(P.capPerDay, points),
    headline: today.length ? `実施（${today.flatMap((w) => w.strength).length}種目）` : isRest ? '休息日' : `直近7日 ${sessions}回`,
    reasons: [
      `直近7日間の筋トレ ${sessions}回 / 目標 週${target}回`,
      '週単位で評価するため、トレーニングしない日があっても減点はありません',
      `休息日の記録 ${restDays}日（休息日も記録するとポイントになります）`,
      '重量や回数の多さはポイントに影響しません（無理な高重量を誘発しないため）',
    ],
    notes,
    breakdown: [
      { label: '直近7日の実施回数', value: `${sessions} / ${target}回`, ratio: clamp01(sessions / target) },
      { label: '今日のボリューム', value: today.length ? `${Math.round(volume)} kg` : '—', ratio: null },
    ],
  }
}

// ───────── 活動量 ─────────
export function cardioMinutes(workouts: Workout[], start: string, end: string): number {
  return workouts.filter((w) => w.date >= start && w.date <= end).reduce((a, w) => a + w.cardio.reduce((b, c) => b + c.minutes, 0), 0)
}

export function evaluateActivity(date: string, workouts: Workout[], daily: Map<string, DailyLog>, goals: AllGoals): StatusResult {
  const A = goals.activity
  const P = POINTS.activity
  const log = daily.get(date)
  const steps = log?.steps ?? null
  const cardioToday = cardioMinutes(workouts, date, date)
  const cardioWeek = cardioMinutes(workouts, addDays(date, -6), date)
  const dailyAct = log?.dailyActivityMin ?? null
  if (steps == null && cardioWeek === 0 && dailyAct == null) {
    return { id: 'activity', score: null, points: 0, headline: '未記録', reasons: ['歩数・有酸素運動の記録がありません'], notes: [], breakdown: [] }
  }
  const comps: number[] = []
  const breakdown: StatusResult['breakdown'] = []
  if (steps != null) {
    const r = clamp01(steps / A.steps)
    comps.push(r)
    breakdown.push({ label: '歩数', value: `${steps.toLocaleString()} / ${A.steps.toLocaleString()}歩`, ratio: r })
  }
  const cr = clamp01(cardioWeek / A.cardioMinPerWeek)
  comps.push(cr)
  breakdown.push({ label: '有酸素運動（直近7日）', value: `${cardioWeek} / ${A.cardioMinPerWeek}分`, ratio: cr })
  if (dailyAct != null) breakdown.push({ label: '日常活動', value: `${dailyAct}分`, ratio: null })
  let points = 0
  if (steps != null) points += steps >= A.steps ? P.stepsFull : steps >= A.steps / 2 ? P.stepsHalf : 0
  points += Math.min(P.cardioCapPerDay, Math.floor(cardioToday / 10) * P.cardioPer10Min)
  return {
    id: 'activity',
    score: Math.round((comps.reduce((a, b) => a + b, 0) / comps.length) * 100),
    points: Math.min(P.capPerDay, points),
    headline: steps != null ? `${steps.toLocaleString()}歩` : `有酸素 直近7日 ${cardioWeek}分`,
    reasons: [
      '歩数（当日）と有酸素運動（直近7日の合計）を目標と比べた平均です',
      '目標を超えた分のポイントはありません（過度な運動を促さないため）',
      '歩数を入力しない日は歩数を評価に含めません',
    ],
    notes: [],
    breakdown,
  }
}

// ───────── 生活習慣 ─────────
export function evaluateLifestyle(date: string, daily: Map<string, DailyLog>, habits: HabitDef[], goals: AllGoals): StatusResult {
  const P = POINTS.lifestyle
  const log = daily.get(date)
  const active = habits.filter((h) => h.active)
  const water = log?.waterMl ?? null
  const habitMap = log?.habits ?? {}
  const recordedHabits = active.filter((h) => h.id in habitMap)
  if (water == null && recordedHabits.length === 0) {
    return { id: 'lifestyle', score: null, points: 0, headline: '未記録', reasons: ['水分・習慣の記録がありません'], notes: [], breakdown: [] }
  }
  const comps: number[] = []
  const breakdown: StatusResult['breakdown'] = []
  let points = 0
  if (water != null) {
    const r = clamp01(water / goals.lifestyle.waterMl)
    comps.push(r)
    breakdown.push({ label: '水分', value: `${water} / ${goals.lifestyle.waterMl} ml`, ratio: r })
    points += P.waterRecord + (r >= 1 ? P.waterGoal : 0)
  }
  if (recordedHabits.length > 0 && active.length > 0) {
    const done = active.filter((h) => habitMap[h.id]).length
    const r = done / active.length
    comps.push(r)
    breakdown.push({ label: '習慣', value: `${done} / ${active.length}`, ratio: r })
    points += done * P.perHabit
    for (const h of active) breakdown.push({ label: `・${h.label}`, value: habitMap[h.id] ? '✓' : '—', ratio: null })
  }
  return {
    id: 'lifestyle',
    score: Math.round((comps.reduce((a, b) => a + b, 0) / comps.length) * 100),
    points: Math.min(P.capPerDay, points),
    headline: water != null ? `水分 ${water}ml` : `習慣 ${pct(comps[0] ?? 0)}`,
    reasons: ['水分摂取量と習慣チェックの達成度の平均です', '水分は飲み水の量（食事中の水分を含まない）の目安です'],
    notes: [],
    breakdown,
  }
}

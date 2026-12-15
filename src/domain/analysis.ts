import { addDays } from './dates'
import type { DayResult } from './engine'
import { sleepMinutes, workoutVolume } from './health'
import type { AppData } from '../storage/schema'

export interface Metric {
  id: string
  label: string
  unit: string
  get: (date: string, ctx: { data: AppData; days: Map<string, DayResult> }) => number | null
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export const METRICS: Metric[] = [
  {
    id: 'sleepHours', label: '睡眠時間', unit: '時間',
    get: (d, { data }) => {
      const l = data.sleep.filter((s) => s.date === d)
      return l.length ? Math.round((l.reduce((a, s) => a + sleepMinutes(s), 0) / 60) * 10) / 10 : null
    },
  },
  {
    id: 'sleepQuality', label: '睡眠の自己評価', unit: '/5',
    get: (d, { data }) => avg(data.sleep.filter((s) => s.date === d && s.quality != null).map((s) => s.quality!)),
  },
  {
    id: 'strengthVolume', label: '筋トレ総ボリューム', unit: 'kg',
    get: (d, { data }) => {
      const w = data.workouts.filter((x) => x.date === d && x.strength.length)
      return w.length ? w.reduce((a, x) => a + workoutVolume(x), 0) : null
    },
  },
  {
    id: 'cardioMin', label: '有酸素運動', unit: '分',
    get: (d, { data }) => {
      const w = data.workouts.filter((x) => x.date === d && x.cardio.length)
      return w.length ? w.reduce((a, x) => a + x.cardio.reduce((b, c) => b + c.minutes, 0), 0) : null
    },
  },
  { id: 'steps', label: '歩数', unit: '歩', get: (d, { data }) => data.daily[d]?.steps ?? null },
  { id: 'weight', label: '体重', unit: 'kg', get: (d, { data }) => data.daily[d]?.weightKg ?? null },
  { id: 'bowel', label: 'お通じの自己評価', unit: '/5', get: (d, { data }) => data.daily[d]?.bowel ?? null },
  { id: 'water', label: '水分', unit: 'ml', get: (d, { data }) => data.daily[d]?.waterMl ?? null },
  { id: 'fiber', label: '食物繊維', unit: 'g', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.fiberG : null) },
  { id: 'energy', label: '摂取カロリー', unit: 'kcal', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.nutrients.values.energyKcal : null) },
  { id: 'protein', label: 'たんぱく質', unit: 'g', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.nutrients.values.protein : null) },
  { id: 'plantKinds', label: '植物性食品の種類', unit: '種類', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.plantKeys.length : null) },
  { id: 'fermented', label: '発酵食品の回数', unit: '回', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.fermentedServings : null) },
  { id: 'wholeGrain', label: '全粒穀物換算', unit: 'g', get: (d, { days }) => (days.get(d)?.gut.recorded ? days.get(d)!.gut.wholeGrainEqG : null) },
  { id: 'overall', label: '総合スコア（参考）', unit: '点', get: (d, { days }) => days.get(d)?.overall ?? null },
]

export const METRIC_BY_ID = Object.fromEntries(METRICS.map((m) => [m.id, m]))

/** 例として提示する組み合わせ（lag=1 は「X の翌日の Y」） */
export const PRESET_PAIRS = [
  { x: 'sleepHours', y: 'strengthVolume', lag: 0, label: '睡眠時間 × 筋トレボリューム' },
  { x: 'steps', y: 'weight', lag: 1, label: '歩数 × 翌日の体重' },
  { x: 'fiber', y: 'bowel', lag: 1, label: '食物繊維 × 翌日のお通じ' },
  { x: 'energy', y: 'weight', lag: 1, label: '摂取カロリー × 翌日の体重' },
]

export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length
  if (n < 3 || n !== ys.length) return null
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  if (sxx === 0 || syy === 0) return null
  return sxy / Math.sqrt(sxx * syy)
}

export const MIN_PAIRS_FOR_R = 7

export function pairs(dates: string[], x: Metric, y: Metric, lag: number, ctx: { data: AppData; days: Map<string, DayResult> }) {
  const pts: { date: string; x: number; y: number }[] = []
  for (const d of dates) {
    const xv = x.get(d, ctx)
    const yv = y.get(addDays(d, lag), ctx)
    if (xv != null && yv != null) pts.push({ date: d, x: xv, y: yv })
  }
  const r = pts.length >= MIN_PAIRS_FOR_R ? pearson(pts.map((p) => p.x), pts.map((p) => p.y)) : null
  return { pts, r }
}

/** 相関係数の言葉による説明（強さのみ。因果は述べない） */
export function describeR(r: number | null, n: number): string {
  if (r == null) return n < MIN_PAIRS_FOR_R ? `データが${n}組のため相関係数を計算していません（${MIN_PAIRS_FOR_R}組以上で表示）` : '値にばらつきがないため計算できません'
  const a = Math.abs(r)
  const body = a < 0.2 ? '相関はほとんど見られません' : `${r > 0 ? '正' : '負'}の${a < 0.4 ? '弱い' : a < 0.7 ? '中程度の' : '強い'}相関があります`
  return `r = ${r.toFixed(2)}（n = ${n}）：${body}。` +
    (n < 30 ? 'データ数が少ないため偶然の影響が大きい可能性があります。' : '')
}

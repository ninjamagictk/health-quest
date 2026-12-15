import type { AmountStatus, Food } from './types'

export const WEIGHT_UNITS: Record<string, number> = { g: 1, グラム: 1, kg: 1000 }
export const VOLUME_UNITS: Record<string, number> = { ml: 1, cc: 1, ミリリットル: 1 }
const SPOON_ML: Record<string, number> = { 大さじ: 15, 小さじ: 5, カップ: 200 }

/** 入力ゆれのある単位表記を正規化 */
export function normalizeUnit(u: string): string {
  const s = u.normalize('NFKC').trim()
  const map: Record<string, string> = {
    G: 'g', グラム: 'g', ｇ: 'g', KG: 'kg', キロ: 'kg', ML: 'ml', mL: 'ml', CC: 'cc', ミリリットル: 'ml',
    こ: '個', コ: '個', ケ: '個', P: 'パック', p: 'パック', 切: '切れ', ぜん: '膳', はい: '杯',
  }
  return map[s] ?? s
}

export interface GramsResult {
  grams: number | null
  status: AmountStatus
  note?: string
}

/**
 * 量と単位から重量(g)を求める。
 * - g / kg はユーザー入力値（entered）
 * - それ以外の単位は目安重量による換算（converted＝推定）
 * - 量や単位の重量が不明な場合は標準量を仮置き（assumed＝推定）
 * - 食品DBにない食品は g 指定以外は重量不明（null）
 */
export function resolveGrams(food: Food | undefined, amount: number | null, unitRaw: string): GramsResult {
  const unit = normalizeUnit(unitRaw || '')
  if (amount != null && amount < 0) amount = 0
  if (amount != null && unit in WEIGHT_UNITS) {
    return { grams: round1(amount * WEIGHT_UNITS[unit]), status: 'entered' }
  }
  if (!food) {
    return { grams: null, status: 'assumed', note: '食品データがないため重量を換算できません' }
  }
  if (amount == null) {
    return {
      grams: food.servingG,
      status: 'assumed',
      note: `量が不明なため標準量 ${food.servingG}g を仮に置いています`,
    }
  }
  if (unit in VOLUME_UNITS) {
    return {
      grams: round1(amount * VOLUME_UNITS[unit] * food.density),
      status: 'converted',
      note: food.density === 1 ? '1ml≒1gとして換算した推定値です' : `比重${food.density}で換算した推定値です`,
    }
  }
  if (unit && food.units[unit] != null) {
    return {
      grams: round1(amount * food.units[unit]),
      status: 'converted',
      note: `1${unit}≒${food.units[unit]}gの目安で換算した推定値です`,
    }
  }
  if (unit in SPOON_ML) {
    return {
      grams: round1(amount * SPOON_ML[unit] * food.density),
      status: 'converted',
      note: `${unit}1=${SPOON_ML[unit]}ml、比重${food.density}で換算した推定値です`,
    }
  }
  if (!unit) {
    const first = Object.entries(food.units)[0]
    if (first) {
      return {
        grams: round1(amount * first[1]),
        status: 'converted',
        note: `単位がないため「${first[0]}」（1${first[0]}≒${first[1]}g）として換算した推定値です`,
      }
    }
  }
  return {
    grams: food.servingG,
    status: 'assumed',
    note: `「${unit || '単位なし'}」の重量が不明なため標準量 ${food.servingG}g を仮に置いています`,
  }
}

/** 食品ごとに選択できる単位一覧 */
export function unitOptions(food: Food | undefined): string[] {
  const base = ['g']
  if (!food) return base
  const own = Object.keys(food.units)
  const extra = ['大さじ', '小さじ', 'ml'].filter((u) => !own.includes(u))
  return [...base, ...own, ...extra]
}

function round1(n: number) {
  return Math.round(n * 10) / 10
}

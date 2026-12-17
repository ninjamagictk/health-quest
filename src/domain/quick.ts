/**
 * 入力の手間を減らすための「よく食べる食品」「最近の食事」「いつもの食事」。
 * 過去の記録をそのまま再利用するだけで、栄養値を新たに推測することはない。
 */
import { getFood } from './foodDb'
import { addDays } from './dates'
import type { Meal, MealItem, MealType } from './types'

export interface TemplateItem {
  foodId: string | null
  name: string
  amount: number | null
  unit: string
}

export interface MealTemplate {
  id: string
  name: string
  mealType?: MealType
  items: TemplateItem[]
  createdAt: string
}

export interface FrequentFood {
  foodId: string
  name: string
  count: number
  /** 最後に記録したときの量（ワンタップで同じ量を入れる） */
  last: TemplateItem
}

const byNewest = (a: Meal, b: Meal) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date))

/** 直近 days 日の記録で回数の多い食品（同じ食事内の重複は1回） */
export function frequentFoods(meals: Meal[], today: string, n = 12, days = 60): FrequentFood[] {
  const from = addDays(today, -days + 1)
  const map = new Map<string, FrequentFood>()
  for (const m of [...meals].sort(byNewest)) {
    if (m.date < from || m.date > today) continue
    const seen = new Set<string>()
    for (const it of m.items) {
      if (!it.foodId || seen.has(it.foodId) || !getFood(it.foodId)) continue
      seen.add(it.foodId)
      const cur = map.get(it.foodId)
      if (cur) cur.count++
      else map.set(it.foodId, { foodId: it.foodId, name: it.name, count: 1, last: toTemplateItem(it) })
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, n)
}

const signature = (m: Meal) => m.items.map((i) => i.foodId ?? `?${i.name}`).sort().join('|')

/** 最近の食事（同じ組み合わせは新しいもの1件だけ） */
export function recentMeals(meals: Meal[], n = 5): Meal[] {
  const out: Meal[] = []
  const seen = new Set<string>()
  for (const m of [...meals].sort(byNewest)) {
    if (!m.items.length) continue
    const sig = signature(m)
    if (seen.has(sig)) continue
    seen.add(sig)
    out.push(m)
    if (out.length >= n) break
  }
  return out
}

/** 同じ食事区分の直近の食事（「前回と同じ」用） */
export function lastMealOfType(meals: Meal[], mealType: MealType, beforeDate?: string): Meal | null {
  return [...meals].sort(byNewest).find((m) => m.mealType === mealType && m.items.length > 0 && (!beforeDate || m.date <= beforeDate)) ?? null
}

export function toTemplateItem(it: Pick<MealItem, 'foodId' | 'name' | 'amount' | 'unit'>): TemplateItem {
  return { foodId: it.foodId, name: it.name, amount: it.amount, unit: it.unit }
}

export function describeItems(items: { name: string }[], max = 4): string {
  const names = items.map((i) => i.name.replace(/（.*?）/g, ''))
  return names.length > max ? `${names.slice(0, max).join('、')} ほか${names.length - max}品` : names.join('、')
}

export function validateTemplates(v: unknown): MealTemplate[] {
  if (!Array.isArray(v)) return []
  return v.filter((t): t is MealTemplate =>
    !!t && typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.items) &&
    t.items.every((i: TemplateItem) => i && typeof i.name === 'string' && typeof i.unit === 'string'))
}

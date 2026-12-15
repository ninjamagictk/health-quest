import { buildItem } from '../src/domain/parser'
import { computeNutrition, getFood } from '../src/domain/foodDb'
import type { Meal, MealType } from '../src/domain/types'
import { emptyData, type AppData } from '../src/storage/schema'

let n = 0
export function meal(date: string, texts: string[], mealType: MealType = 'breakfast'): Meal {
  const items = texts.map((t) => {
    const it = buildItem(t)
    const { matchKind: _m, suggestions: _s, note: _n, ...rest } = it
    return { ...rest, nutrition: computeNutrition(getFood(rest.foodId), rest.grams, rest.amountStatus !== 'entered') }
  })
  return { id: `meal-${++n}`, date, mealType, items, createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z` }
}

export function data(patch: Partial<AppData> = {}): AppData {
  return { ...emptyData(new Date('2026-12-01T00:00:00Z')), ...patch }
}

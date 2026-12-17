import raw from '../data/foods.generated.json'
import type { Food, ItemNutrition, NutrientKey, NutrientValue } from './types'
import { normalizeText, similarity } from './text'

export const foodDbMeta = raw.meta
export const NUTRIENT_KEYS = raw.meta.nutrients as NutrientKey[]

export const NUTRIENT_LABELS: Record<NutrientKey, { label: string; unit: string }> = {
  energyKcal: { label: 'エネルギー', unit: 'kcal' },
  protein: { label: 'たんぱく質', unit: 'g' },
  fat: { label: '脂質', unit: 'g' },
  carbohydrate: { label: '炭水化物', unit: 'g' },
  fiberTotal: { label: '食物繊維総量', unit: 'g' },
  salt: { label: '食塩相当量', unit: 'g' },
}

export const foods: Food[] = raw.foods as unknown as Food[]
const byId = new Map(foods.map((f) => [f.id, f]))

export function getFood(id: string | null | undefined): Food | undefined {
  return id ? byId.get(id) : undefined
}

interface AliasEntry {
  key: string
  food: Food
}
const aliasIndex: AliasEntry[] = foods
  .flatMap((f) => [f.name, ...f.aliases].map((a) => ({ key: normalizeText(a), food: f })))
  .sort((a, b) => b.key.length - a.key.length)

export type MatchKind = 'exact' | 'contains' | 'none'

/** 入力名から食品を特定。完全一致 → 最長の別名を含む → 見つからない */
const DISH_MODIFIER = new RegExp('^(' + ['大盛り', '大盛', '特盛', '並盛', '並', '中盛', '小盛り', '小盛', 'ミニ', '手作り', '自家製', '市販', '冷凍', '残り', '昨日の', 'の', 'ご飯', 'ごはん']
  .map((w) => normalizeText(w)).join('|') + ')*$')

export function matchFood(name: string): { food: Food | null; kind: MatchKind } {
  const n = normalizeText(name)
  if (!n) return { food: null, kind: 'none' }
  const exact = aliasIndex.find((e) => e.key === n)
  if (exact) return { food: exact.food, kind: 'exact' }
  // 別名が2文字以上で、入力に含まれるもの（最長優先）
  // 料理名は「カレー」⊂「カレーパン」のように別の料理を指しやすい。
  // 料理名の部分一致は、残りが大盛り・手作りなどの修飾語だけのときに限って認め、
  // それ以外は（「パン」など別の食品に寄せず）未確定にして候補から選んでもらう
  const contained = aliasIndex.find((e) => e.key.length >= 2 && n.includes(e.key))
  if (contained?.food.category === '料理' && !DISH_MODIFIER.test(n.replace(contained.key, ''))) return { food: null, kind: 'none' }
  if (contained && contained.food.category !== '料理' && aliasIndex.some((e) => e.food.category === '料理' && e.key.length >= 2 && n.includes(e.key) && !DISH_MODIFIER.test(n.replace(e.key, '')))) return { food: null, kind: 'none' }
  if (contained) return { food: contained.food, kind: 'contains' }
  return { food: null, kind: 'none' }
}

/** 検索・候補表示用 */
export function searchFoods(query: string, limit = 8): Food[] {
  const q = normalizeText(query)
  if (!q) return []
  const scored = new Map<string, number>()
  for (const e of aliasIndex) {
    let s = 0
    if (e.key === q) s = 3
    else if (e.key.startsWith(q)) s = 2.2
    else if (e.key.includes(q)) s = 1.8
    else if (q.includes(e.key) && e.key.length >= 2) s = 1.5
    else s = similarity(q, e.key)
    if (s >= 0.4) scored.set(e.food.id, Math.max(scored.get(e.food.id) ?? 0, s))
  }
  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => byId.get(id)!)
}

/**
 * 複合食品を成分表の食品に展開する。
 * 戻り値の grams は各構成食品の重量。foodId=null の部分（だし等）は含めない。
 */
export function expandFood(food: Food, grams: number): { food: Food; grams: number }[] {
  if (food.kind !== 'composite' || !food.components) return [{ food, grams }]
  const out: { food: Food; grams: number }[] = []
  for (const c of food.components) {
    if (!c.foodId) continue
    const f = byId.get(c.foodId)
    if (f) out.push(...expandFood(f, grams * c.ratio))
  }
  return out
}

/**
 * 食品と重量から栄養量を計算。未測定の成分は捏造せず null / partial にする。
 */
export function computeNutrition(food: Food | undefined, grams: number | null, amountEstimated: boolean): ItemNutrition {
  const values: ItemNutrition['values'] = {}
  const quality: ItemNutrition['quality'] = {}
  if (!food || grams == null) {
    for (const k of NUTRIENT_KEYS) {
      values[k] = null
      quality[k] = 'unknown'
    }
    return { values, quality }
  }
  const parts = expandFood(food, grams)
  for (const k of NUTRIENT_KEYS) {
    let sum = 0
    let known = 0
    let missing = 0
    let est = amountEstimated || food.kind === 'composite'
    for (const p of parts) {
      const nv = p.food.per100g?.[k] as NutrientValue | undefined
      if (!nv || nv[0] == null) {
        missing++
        continue
      }
      known++
      sum += (nv[0] * p.grams) / 100
      if (nv[1] === 'e') est = true
    }
    if (known === 0) {
      values[k] = null
      quality[k] = 'unknown'
    } else {
      values[k] = Math.round(sum * 100) / 100
      quality[k] = missing > 0 ? 'partial' : est ? 'estimated' : 'measured'
    }
  }
  return { values, quality }
}

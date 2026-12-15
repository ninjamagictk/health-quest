import { computeNutrition, expandFood, getFood, NUTRIENT_KEYS } from './foodDb'
import { GRAIN_FACTOR, GUT_STATUS_ORDER, POINTS, type AllGoals, type GutStatusId } from './config'
import type { BalanceGroup, Meal, NutrientKey } from './types'

export interface GutStatusResult {
  id: GutStatusId
  /** 0〜100。記録なしは null */
  score: number | null
  /** 目標達成率（1 = 100%、上限なし） */
  achievement: number
  value: number
  goal: number
  unit: string
  points: number
  intakePoints: number
  bonusPoints: number
  reasons: string[]
  contributions: { name: string; text: string }[]
}

export interface NutrientTotals {
  values: Record<NutrientKey, number>
  /** その栄養素が不明な品目数（未登録食品・未測定） */
  unknownItems: Record<NutrientKey, number>
  estimated: boolean
}

export interface GutDayResult {
  date: string
  recorded: boolean
  itemCount: number
  statuses: Record<GutStatusId, GutStatusResult>
  overall: number | null
  points: number
  plantKeys: string[]
  fermentedKeys: string[]
  nutrients: NutrientTotals
  fiberG: number
  wholeGrainEqG: number
  fermentedServings: number
  /** 品目ID→ポイント（上限適用後の按分） */
  itemPoints: Record<string, number>
  /** 食品ID→ポイント */
  foodPoints: Record<string, number>
  balanceGrams: Record<BalanceGroup, number>
}

const BALANCE_LABEL: Record<BalanceGroup, string> = {
  staple: '主食',
  main: '主菜（肉・魚・卵・大豆）',
  side: '副菜（野菜・きのこ・海藻・いも）',
  dairy: '乳製品',
  fruit: '果物',
}

const r1 = (n: number) => Math.round(n * 10) / 10

export function computeGutDay(date: string, meals: Meal[], goals: AllGoals): GutDayResult {
  const g = goals.gut
  const P = POINTS.gut
  const dayMeals = meals.filter((m) => m.date === date)
  const items = dayMeals.flatMap((m) => m.items.map((it) => ({ meal: m, it })))

  const raw: Record<GutStatusId, Record<string, number>> = {
    fiber: {}, diversity: {}, fermented: {}, wholeGrain: {}, balance: {},
  }
  const add = (s: GutStatusId, itemId: string, p: number) => {
    raw[s][itemId] = (raw[s][itemId] ?? 0) + p
  }
  const contributions: Record<GutStatusId, { name: string; text: string }[]> = {
    fiber: [], diversity: [], fermented: [], wholeGrain: [], balance: [],
  }

  const totals: NutrientTotals = {
    values: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>,
    unknownItems: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>,
    estimated: false,
  }
  const plantKeys = new Set<string>()
  const fermentedKinds = new Set<string>()
  const fermentedServed = new Set<string>() // mealId|foodId
  const legumeCredited = new Set<string>()
  const balanceGrams: Record<BalanceGroup, number> = { staple: 0, main: 0, side: 0, dairy: 0, fruit: 0 }
  let fiber = 0
  let wgEq = 0
  let fermentedServings = 0
  const fiberUnknownNames: string[] = []

  for (const { meal, it } of items) {
    const food = getFood(it.foodId)
    const n = computeNutrition(food, it.grams, it.amountStatus !== 'entered')
    for (const k of NUTRIENT_KEYS) {
      const v = n.values[k]
      if (v == null) totals.unknownItems[k]++
      else totals.values[k] += v
      if (n.quality[k] === 'estimated' || n.quality[k] === 'partial') totals.estimated = true
    }
    if (it.amountStatus !== 'entered') totals.estimated = true

    const f = n.values.fiberTotal
    if (f == null) fiberUnknownNames.push(it.name)
    else if (f > 0) {
      fiber += f
      add('fiber', it.id, f * P.fiberPerGram)
      contributions.fiber.push({ name: it.name, text: `食物繊維 ${r1(f)}g` })
    }
    if (!food || it.grams == null || it.grams <= 0) continue

    for (const c of expandFood(food, it.grams)) {
      const cf = c.food
      if (cf.legume && c.grams >= P.legumeMinG && !legumeCredited.has(cf.id)) {
        legumeCredited.add(cf.id)
        add('fiber', it.id, P.legumeItem)
        contributions.fiber.push({ name: it.name, text: `豆類 +${P.legumeItem}pt` })
      }
      if (cf.diversityKey && !plantKeys.has(cf.diversityKey)) {
        plantKeys.add(cf.diversityKey)
        add('diversity', it.id, P.plantKindNew)
        contributions.diversity.push({ name: it.name, text: `新しい種類（${cf.name}）` })
      }
      if (cf.fermented && c.grams >= cf.fermented.minG) {
        const key = `${meal.id}|${cf.id}`
        if (!fermentedServed.has(key)) {
          fermentedServed.add(key)
          fermentedServings++
          add('fermented', it.id, P.fermentedServing)
          let text = `${cf.name} ${r1(c.grams)}g → 1回分`
          if (!fermentedKinds.has(cf.id)) {
            fermentedKinds.add(cf.id)
            add('fermented', it.id, P.fermentedNewKind)
            text += '（新しい種類）'
          }
          contributions.fermented.push({ name: it.name, text })
        }
      } else if (cf.fermented) {
        contributions.fermented.push({
          name: it.name,
          text: `${r1(c.grams)}g（1回分の目安 ${cf.fermented.minG}g 未満のため回数に数えません）`,
        })
      }
      if (cf.grainType) {
        const eq = c.grams * GRAIN_FACTOR[cf.grainType]
        if (eq > 0) {
          wgEq += eq
          add('wholeGrain', it.id, (eq / 10) * P.wholeGrainPer10g)
          contributions.wholeGrain.push({
            name: it.name,
            text: `${cf.name} ${r1(c.grams)}g × ${GRAIN_FACTOR[cf.grainType]} = ${r1(eq)}g`,
          })
        }
      }
      if (cf.balanceGroup) balanceGrams[cf.balanceGroup] += c.grams
    }
  }
  for (const k of NUTRIENT_KEYS) totals.values[k] = Math.round(totals.values[k] * 10) / 10

  // バランス: 区分ごとの達成度の平均
  const groups = Object.keys(balanceGrams) as BalanceGroup[]
  const groupRatios = groups.map((gr) => Math.min(1, balanceGrams[gr] / goals.balanceTargets[gr]))
  const balanceAch = groupRatios.reduce((a, b) => a + b, 0) / groups.length
  let balanceRaw = 0
  groups.forEach((gr, i) => {
    if (groupRatios[i] >= 0.5) balanceRaw += P.balanceGroupHalf
    contributions.balance.push({
      name: BALANCE_LABEL[gr],
      text: `${Math.round(balanceGrams[gr])}g / 目安${goals.balanceTargets[gr]}g（${Math.round(groupRatios[i] * 100)}%）`,
    })
  })

  const recorded = items.length > 0
  const defs: Record<GutStatusId, { value: number; goal: number; unit: string; reasons: string[] }> = {
    fiber: {
      value: r1(fiber),
      goal: g.fiberG,
      unit: 'g',
      reasons: [
        `食物繊維総量 ${r1(fiber)}g / 目標 ${g.fiberG}g`,
        '数値は日本食品標準成分表（八訂）増補2023年の値と記録した量から計算',
        ...(fiberUnknownNames.length ? [`栄養データがない・未測定のため計算に含めていない品目: ${fiberUnknownNames.join('、')}`] : []),
      ],
    },
    diversity: {
      value: plantKeys.size,
      goal: g.plantKindsPerDay,
      unit: '種類',
      reasons: [
        `植物性食品 ${plantKeys.size}種類 / 目標 ${g.plantKindsPerDay}種類`,
        '同じ植物（例：白米と玄米、納豆と豆腐）は1種類として数えます',
      ],
    },
    fermented: {
      value: fermentedServings,
      goal: g.fermentedServings,
      unit: '回',
      reasons: [
        `発酵食品 ${fermentedServings}回（${fermentedKinds.size}種類） / 目標 ${g.fermentedServings}回`,
        '食品ごとの「1回分の目安量」以上を1回と数えます（同じ食事内の同じ食品は1回）',
        '摂取回数の記録であり、腸内細菌の増減を示すものではありません',
      ],
    },
    wholeGrain: {
      value: r1(wgEq),
      goal: g.wholeGrainG,
      unit: 'g',
      reasons: [
        `全粒穀物換算 ${r1(wgEq)}g / 目標 ${g.wholeGrainG}g`,
        '換算係数（アプリ独自）: 玄米・全粒粉・オートミール等 ×1.0、胚芽精米・分づき米・押麦・そば等 ×0.5、精製穀物 ×0',
      ],
    },
    balance: {
      value: Math.round(balanceAch * 100),
      goal: 100,
      unit: '%',
      reasons: [
        '主食・主菜・副菜・乳製品・果物の量を1日の目安と比べた平均（アプリ独自の簡易指標）',
        '食べ物の善し悪しを判定するものではありません',
      ],
    },
  }
  const achievements: Record<GutStatusId, number> = {
    fiber: fiber / g.fiberG,
    diversity: plantKeys.size / g.plantKindsPerDay,
    fermented: fermentedServings / g.fermentedServings,
    wholeGrain: wgEq / g.wholeGrainG,
    balance: balanceAch,
  }
  raw.balance['__balance'] = balanceRaw

  const itemPoints: Record<string, number> = {}
  const statuses = {} as Record<GutStatusId, GutStatusResult>
  let points = 0
  for (const id of GUT_STATUS_ORDER) {
    const rawSum = Object.values(raw[id]).reduce((a, b) => a + b, 0)
    const cap = P.capPerStatus[id]
    const intake = Math.min(cap, rawSum)
    const scale = rawSum > 0 ? intake / rawSum : 0
    for (const [itemId, p] of Object.entries(raw[id])) {
      if (itemId.startsWith('__')) continue
      itemPoints[itemId] = (itemPoints[itemId] ?? 0) + p * scale
    }
    const ach = achievements[id]
    const bonus = recorded ? (ach >= 0.5 ? P.goalHalfBonus : 0) + (ach >= 1 ? P.goalFullBonus : 0) : 0
    const total = Math.round(intake + bonus)
    points += total
    statuses[id] = {
      id,
      score: recorded ? Math.round(Math.min(1, ach) * 100) : null,
      achievement: ach,
      ...defs[id],
      points: total,
      intakePoints: Math.round(intake),
      bonusPoints: bonus,
      contributions: contributions[id],
    }
  }
  const foodPoints: Record<string, number> = {}
  for (const { it } of items) if (it.foodId) foodPoints[it.foodId] = (foodPoints[it.foodId] ?? 0) + (itemPoints[it.id] ?? 0)

  const scores = GUT_STATUS_ORDER.map((id) => statuses[id].score).filter((s): s is number => s != null)
  return {
    date,
    recorded,
    itemCount: items.length,
    statuses,
    overall: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    points,
    plantKeys: [...plantKeys],
    fermentedKeys: [...fermentedKinds],
    nutrients: totals,
    fiberG: r1(fiber),
    wholeGrainEqG: r1(wgEq),
    fermentedServings,
    itemPoints,
    foodPoints,
    balanceGrams,
  }
}

/** 期間内の植物性食品のユニーク種類数（週・月の多様性） */
export function plantKindsInRange(meals: Meal[], start: string, end: string): string[] {
  const keys = new Set<string>()
  for (const m of meals) {
    if (m.date < start || m.date > end) continue
    for (const it of m.items) {
      const f = getFood(it.foodId)
      if (!f || !it.grams) continue
      for (const c of expandFood(f, it.grams)) if (c.food.diversityKey && c.grams > 0) keys.add(c.food.diversityKey)
    }
  }
  return [...keys]
}

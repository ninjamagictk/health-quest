import { describe, expect, it } from 'vitest'
import { parseMealText } from '../src/domain/parser'
import { computeNutrition, expandFood, foods, getFood, matchFood } from '../src/domain/foodDb'
import { computeGutDay } from '../src/domain/gut'
import { DEFAULT_GOALS } from '../src/domain/config'
import { frequentFoods, lastMealOfType, recentMeals, validateTemplates } from '../src/domain/quick'
import { migrate, emptyData } from '../src/storage/schema'
import { meal } from './helpers'

const one = (t: string) => parseMealText(t)[0].items[0]

describe('料理データ', () => {
  it('カレーライスは「ごはん200g＋ポークカレー180g」の組み合わせで、推定値として計算する', () => {
    const it0 = one('カレーライス')
    expect(it0.foodId).toBe('c_curry_rice')
    expect(it0).toMatchObject({ grams: 380, amountStatus: 'assumed' })
    const f = getFood('c_curry_rice')!
    expect(f.note).toMatch(/ごはん200g＋ポークカレー180g/)
    const parts = expandFood(f, 380)
    const g = Object.fromEntries(parts.map((p) => [p.food!.id, Math.round(p.grams)]))
    expect(g).toEqual({ m01088: 200, m18041: 180 })
    const n = computeNutrition(f, 380, true)
    // ごはん 156kcal/100g ×2 ＋ ポークカレー 116kcal/100g ×1.8 = 312 + 208.8
    expect(n.values.energyKcal).toBeCloseTo(520.8, 0)
    expect(n.quality.energyKcal).toBe('estimated')
  })

  it('牛丼・親子丼・唐揚げ・餃子・豚汁・肉じゃがを認識する', () => {
    expect(one('牛丼').foodId).toBe('c_gyudon')
    expect(one('親子丼').foodId).toBe('c_oyakodon')
    expect(one('唐揚げ3個')).toMatchObject({ foodId: 'm18054', grams: 75, amountStatus: 'converted' })
    expect(one('餃子6個')).toMatchObject({ foodId: 'm18002', grams: 150 })
    expect(one('豚汁1杯')).toMatchObject({ foodId: 'm18028', grams: 200 })
    expect(one('肉じゃが').foodId).toBe('m18036')
    expect(one('カレーライス大盛り').foodId).toBe('c_curry_rice')
  })

  it('料理名の一部だけ一致する別の料理は、他の食品に寄せず未確定にする', () => {
    expect(matchFood('カレーパン').food).toBeNull()
    expect(matchFood('カレーうどん').food).toBeNull()
    expect(matchFood('唐揚げ弁当').food).toBeNull()
    expect(one('カレーパン').suggestions.length).toBeGreaterThan(0)
  })

  it('料理は成分表の料理群の値を使い、植物の種類数・発酵食品には数えない', () => {
    const dishes = foods.filter((f) => f.category === '料理' && f.kind === 'mext')
    expect(dishes.length).toBe(48)
    for (const f of dishes) {
      expect(f.source?.group).toBe('18')
      expect(f.diversityKey).toBeNull()
      expect(f.fermented).toBeNull()
      expect(f.note).toBeTruthy()
    }
    const d = computeGutDay('2026-12-15', [meal('2026-12-15', ['肉じゃが200g', '豚汁1杯', 'きんぴら'])], DEFAULT_GOALS)
    expect(d.plantKeys).toEqual([])
  })

  it('おからと卯の花いりは別の食品', () => {
    expect(one('おから50g').foodId).toBe('m04051')
    expect(one('卯の花').foodId).toBe('m18029')
  })
})

describe('かんたん入力', () => {
  const meals = [
    meal('2026-12-13', ['納豆1パック', 'ごはん150g', 'キムチ30g'], 'breakfast'),
    meal('2026-12-14', ['納豆1パック', 'ごはん150g', 'キムチ30g'], 'breakfast'),
    meal('2026-12-14', ['カレーライス'], 'dinner'),
    meal('2026-12-15', ['納豆2パック', '卵1個'], 'breakfast'),
  ]

  it('よく食べる食品は回数順で、前回の量を持つ', () => {
    const f = frequentFoods(meals, '2026-12-15')
    expect(f[0]).toMatchObject({ foodId: 'm04046', count: 3 })
    expect(f[0].last).toMatchObject({ amount: 2, unit: 'パック' })
  })

  it('前回と同じ: 同じ食事区分の最新の食事', () => {
    expect(lastMealOfType(meals, 'breakfast')?.date).toBe('2026-12-15')
    expect(lastMealOfType(meals, 'breakfast', '2026-12-14')?.date).toBe('2026-12-14')
    expect(lastMealOfType(meals, 'lunch')).toBeNull()
  })

  it('最近の食事は同じ組み合わせを1件にまとめる', () => {
    const r = recentMeals(meals)
    expect(r.map((m) => m.date)).toEqual(['2026-12-15', '2026-12-14', '2026-12-14'])
  })

  it('いつもの食事は保存・読み込みでき、壊れた項目は除外する', () => {
    const t = { id: 't1', name: 'いつもの朝食', items: [{ foodId: 'm04046', name: '納豆', amount: 1, unit: 'パック' }], createdAt: 'x' }
    const d = migrate(JSON.parse(JSON.stringify({ ...emptyData(), templates: [t, { id: 3 }] })))
    expect(d.templates).toEqual([t])
    const old = { ...emptyData() } as Record<string, unknown>
    delete old.templates
    expect(migrate(old).templates).toEqual([])
    expect(validateTemplates('x')).toEqual([])
  })
})

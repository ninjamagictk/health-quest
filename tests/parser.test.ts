import { describe, expect, it } from 'vitest'
import { extractQuantity, parseMealText } from '../src/domain/parser'
import { computeNutrition, foods, getFood, matchFood } from '../src/domain/foodDb'
import { resolveGrams } from '../src/domain/units'

describe('食事テキストの解析', () => {
  it('仕様の入力例を4品目に分解し、量と推定区分を正しく付ける', () => {
    const [m] = parseMealText('朝食：大麦ご飯150g、納豆1パック、卵1個、キムチ30g', new Date(2026, 11, 15, 20, 0))
    expect(m.mealType).toBe('breakfast')
    expect(m.mealTypeDetected).toBe(true)
    expect(m.items.map((i) => i.foodId)).toEqual(['c_mugigohan', 'm04046', 'm12004', 'm06236'])
    const [rice, natto, egg, kimchi] = m.items
    expect(rice).toMatchObject({ grams: 150, amountStatus: 'entered', unit: 'g' })
    expect(natto).toMatchObject({ grams: 45, amountStatus: 'converted', unit: 'パック', amount: 1 })
    expect(egg).toMatchObject({ grams: 50, amountStatus: 'converted', unit: '個' })
    expect(kimchi).toMatchObject({ grams: 30, amountStatus: 'entered' })
  })

  it('量がない場合は勝手に確定せず「推定（標準量）」として扱う', () => {
    const [m] = parseMealText('納豆')
    expect(m.items[0]).toMatchObject({ foodId: 'm04046', grams: 45, amountStatus: 'assumed' })
    expect(m.items[0].note).toContain('標準量')
  })

  it('食品データがない食品は栄養情報を作らない', () => {
    const [m] = parseMealText('ドラゴンフルーツ100g')
    const it = m.items[0]
    expect(it.foodId).toBeNull()
    expect(it.grams).toBe(100)
    const n = computeNutrition(getFood(it.foodId), it.grams, false)
    expect(Object.values(n.values).every((v) => v === null)).toBe(true)
    expect(Object.values(n.quality).every((q) => q === 'unknown')).toBe(true)
  })

  it('未登録食品で量がg以外なら重量も不明（null）のまま', () => {
    const [m] = parseMealText('謎の料理1皿')
    expect(m.items[0].grams).toBeNull()
  })

  it('複数の食事区分をまとめて入力できる', () => {
    const ms = parseMealText('朝食：納豆、ごはん1杯\n昼食：そば1杯\n夕食: 鮭1切れ、ブロッコリー50g')
    expect(ms.map((m) => m.mealType)).toEqual(['breakfast', 'lunch', 'dinner'])
    expect(ms[2].items.map((i) => i.foodId)).toEqual(['m10134', 'm06263'])
  })

  it('漢数字・大さじ・半分・分数を読み取る', () => {
    expect(extractQuantity('ご飯二杯')).toEqual({ name: 'ご飯', amount: 2, unit: '杯' })
    expect(extractQuantity('みそ大さじ1')).toEqual({ name: 'みそ', amount: 1, unit: '大さじ' })
    expect(extractQuantity('バナナ半分')).toEqual({ name: 'バナナ', amount: 0.5, unit: '' })
    expect(extractQuantity('りんご1/2個')).toEqual({ name: 'りんご', amount: 0.5, unit: '個' })
    expect(extractQuantity('ヨーグルト１００ｇ')).toEqual({ name: 'ヨーグルト', amount: 100, unit: 'g' })
    // 「半つき米」の「半」は量ではない
    expect(extractQuantity('半つき米150g')).toEqual({ name: '半つき米', amount: 150, unit: 'g' })
  })

  it('大さじは食品ごとの重量で換算する', () => {
    const [m] = parseMealText('みそ大さじ1')
    expect(m.items[0]).toMatchObject({ foodId: 'm17045', grams: 18, amountStatus: 'converted' })
  })

  it('最長一致で食品を特定する（大麦ご飯は白米ではなく麦ごはん）', () => {
    expect(matchFood('大麦ご飯').food?.id).toBe('c_mugigohan')
    expect(matchFood('玄米ごはん').food?.id).toBe('m01085')
    expect(matchFood('ひきわり納豆').food?.id).toBe('m04047')
    expect(matchFood('トマト').food?.id).toBe('m06182')
    expect(matchFood('とまと').food?.id).toBe('m06182') // ひらがな入力
  })

  it('見つからない場合は候補を出す', () => {
    const [m] = parseMealText('ブロコリー')
    expect(m.items[0].foodId).toBeNull()
    expect(m.items[0].suggestions).toContain('m06263')
  })
})

describe('食品DB', () => {
  it('すべてのMEXT食品は食品番号と成分表の名称を持つ', () => {
    for (const f of foods.filter((x) => x.kind === 'mext')) {
      expect(f.source?.code).toMatch(/^\d{5}$/)
      expect(f.source?.officialName.length).toBeGreaterThan(0)
    }
  })

  it('成分表の値を正しく保持している（例: 糸引き納豆の食物繊維 9.5g/100g）', () => {
    expect(getFood('m04046')?.per100g?.fiberTotal).toEqual([9.5, 'm'])
    expect(getFood('m17063')?.per100g?.fiberTotal).toEqual([null, 'na']) // こしょう: 未測定
    expect(getFood('m01209')?.per100g?.fiberTotal).toEqual([1.9, 'e']) // クロワッサン: 推定値
  })

  it('未測定の成分は合計に含めず unknown とし、推定値は estimated とする', () => {
    const pepper = computeNutrition(getFood('m17063'), 1, false)
    expect(pepper.values.fiberTotal).toBeNull()
    expect(pepper.quality.fiberTotal).toBe('unknown')
    const natto = computeNutrition(getFood('m04046'), 45, false)
    expect(natto.values.fiberTotal).toBeCloseTo(4.28, 2)
    expect(natto.quality.fiberTotal).toBe('measured')
    expect(computeNutrition(getFood('m04046'), 45, true).quality.fiberTotal).toBe('estimated')
  })

  it('複合食品は構成食品から計算し推定値扱い', () => {
    const n = computeNutrition(getFood('c_mugigohan'), 100, false)
    // 白米めし1.5×0.7 + 押麦めし4.2×0.3 = 2.31
    expect(n.values.fiberTotal).toBeCloseTo(2.31, 2)
    expect(n.quality.fiberTotal).toBe('estimated')
  })

  it('単位換算', () => {
    const natto = getFood('m04046')
    expect(resolveGrams(natto, 2, 'パック')).toMatchObject({ grams: 90, status: 'converted' })
    expect(resolveGrams(natto, 0.1, 'kg')).toMatchObject({ grams: 100, status: 'entered' })
    expect(resolveGrams(natto, 1, '皿')).toMatchObject({ grams: 45, status: 'assumed' })
    expect(resolveGrams(getFood('m13003'), 200, 'ml')).toMatchObject({ grams: 206, status: 'converted' })
  })
})

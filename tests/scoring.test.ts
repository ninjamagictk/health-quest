import { describe, expect, it } from 'vitest'
import { computeGutDay, plantKindsInRange } from '../src/domain/gut'
import { DEFAULT_GOALS, POINTS, levelFromXp } from '../src/domain/config'
import { meal } from './helpers'

const G = DEFAULT_GOALS

describe('腸活スコア・ポイント計算', () => {
  it('仕様の入力例の各ステータスを計算する', () => {
    const r = computeGutDay('2026-12-15', [meal('2026-12-15', ['大麦ご飯150g', '納豆1パック', '卵1個', 'キムチ30g'])], G)
    // 食物繊維: 麦ごはん150g (1.5*105+4.2*45)/100=3.465, 納豆45g 4.275, 卵 0, キムチ30g 0.66 → 8.4
    expect(r.fiberG).toBeCloseTo(8.4, 1)
    expect(r.statuses.fiber.score).toBe(Math.round((r.fiberG / 20) * 100))
    // 植物: rice, barley, soy, napa = 4 種類
    expect(r.plantKeys.sort()).toEqual(['barley', 'napa', 'rice', 'soy'])
    // 発酵: 納豆45g(>=20), キムチ30g(>=20) = 2回
    expect(r.fermentedServings).toBe(2)
    expect(r.statuses.fermented.score).toBe(100)
    // 全粒穀物換算: 押麦部分 45g × 0.5 = 22.5
    expect(r.wholeGrainEqG).toBeCloseTo(22.5, 1)
  })

  it('ポイント = 摂取ポイント（上限あり）+ 目標達成ボーナス', () => {
    const r = computeGutDay('2026-12-15', [meal('2026-12-15', ['大麦ご飯150g', '納豆1パック', '卵1個', 'キムチ30g'])], G)
    const P = POINTS.gut
    // 食物繊維: 8.4g×2 + 豆類4 = 20.8 → 21, 達成率42% → ボーナス0
    expect(r.statuses.fiber.intakePoints).toBe(21)
    expect(r.statuses.fiber.bonusPoints).toBe(0)
    // 発酵: 2回×6 + 新種類2×2 = 16, 達成100% → +5+10
    expect(r.statuses.fermented.intakePoints).toBe(2 * P.fermentedServing + 2 * P.fermentedNewKind)
    expect(r.statuses.fermented.bonusPoints).toBe(P.goalHalfBonus + P.goalFullBonus)
    // 合計は各ステータスの合計
    const sum = Object.values(r.statuses).reduce((a, s) => a + s.points, 0)
    expect(r.points).toBe(sum)
    // 品目別の按分合計は摂取ポイント合計と一致（バランスは品目に按分しない）
    const itemSum = Object.values(r.itemPoints).reduce((a, b) => a + b, 0)
    const intakeExceptBalance = (['fiber', 'diversity', 'fermented', 'wholeGrain'] as const).reduce((a, k) => a + r.statuses[k].intakePoints, 0)
    expect(Math.abs(itemSum - intakeExceptBalance)).toBeLessThan(2) // 各ステータスで四捨五入するため±2以内
  })

  it('同じ植物は重複カウントしない（同日・同じ食品の複数回／別食品でも同じ植物）', () => {
    const r = computeGutDay('2026-12-15', [
      meal('2026-12-15', ['ごはん1杯', '玄米ごはん1杯', '納豆', '豆腐100g', 'みそ汁']),
      meal('2026-12-15', ['納豆', 'ごはん1杯'], 'dinner'),
    ], G)
    expect(r.plantKeys.sort()).toEqual(['rice', 'soy'])
  })

  it('週・月単位でも重複なく種類数を数える', () => {
    const meals = [
      meal('2026-12-14', ['キャベツ50g', 'トマト1個']),
      meal('2026-12-15', ['キャベツ30g', 'にんじん20g']),
      meal('2026-12-21', ['ピーマン1個']), // 翌週
    ]
    expect(plantKindsInRange(meals, '2026-12-14', '2026-12-20').sort()).toEqual(['cabbage', 'carrot', 'tomato'])
    expect(plantKindsInRange(meals, '2026-12-01', '2026-12-31')).toHaveLength(4)
  })

  it('発酵食品は1回分の目安量未満なら回数に数えない', () => {
    const r = computeGutDay('2026-12-15', [meal('2026-12-15', ['キムチ10g'])], G)
    expect(r.fermentedServings).toBe(0)
    expect(r.statuses.fermented.contributions[0].text).toContain('未満')
  })

  it('摂取ポイントは上限で頭打ち', () => {
    const r = computeGutDay('2026-12-15', [meal('2026-12-15', ['おから500g', 'ごぼう300g'])], G)
    expect(r.fiberG).toBeGreaterThan(70)
    expect(r.statuses.fiber.intakePoints).toBe(POINTS.gut.capPerStatus.fiber)
    expect(r.statuses.fiber.score).toBe(100)
    expect(r.statuses.fiber.achievement).toBeGreaterThan(3)
  })

  it('記録がない日は 0 点ではなく null（未記録）', () => {
    const r = computeGutDay('2026-12-16', [meal('2026-12-15', ['納豆'])], G)
    expect(r.recorded).toBe(false)
    expect(r.overall).toBeNull()
    expect(r.points).toBe(0)
  })

  it('未登録食品・未測定の成分は根拠欄で明示し、合計に含めない', () => {
    const r = computeGutDay('2026-12-15', [meal('2026-12-15', ['ドラゴンフルーツ100g', 'こしょう少々', '納豆'])], G)
    expect(r.statuses.fiber.reasons.join()).toContain('ドラゴンフルーツ')
    expect(r.statuses.fiber.reasons.join()).toContain('こしょう')
    expect(r.nutrients.unknownItems.energyKcal).toBe(1) // こしょうはエネルギーは収載、ドラゴンフルーツのみ不明
  })

  it('目標値を変えるとスコアが変わる', () => {
    const m = [meal('2026-12-15', ['納豆1パック'])]
    const a = computeGutDay('2026-12-15', m, G).statuses.fiber.score!
    const b = computeGutDay('2026-12-15', m, { ...G, gut: { ...G.gut, fiberG: 10 } }).statuses.fiber.score!
    expect(b).toBeGreaterThan(a)
  })

  it('レベル計算', () => {
    expect(levelFromXp(0).level).toBe(1)
    expect(levelFromXp(99).level).toBe(1)
    expect(levelFromXp(100).level).toBe(2)
    expect(levelFromXp(300).level).toBe(3)
  })
})

import { describe, expect, it } from 'vitest'
import { exportJson, importJson, LEGACY_KEY, loadData, memoryStorage, saveData, STORAGE_KEY } from '../src/storage/repository'
import { DataError } from '../src/storage/schema'
import { describeR, METRIC_BY_ID, pairs, pearson } from '../src/domain/analysis'
import { computeAllDays } from '../src/domain/engine'
import { data, meal } from './helpers'

describe('保存・読み込み', () => {
  it('保存したデータを再読み込みできる', () => {
    const st = memoryStorage()
    const d = data({ meals: [meal('2026-12-15', ['納豆', 'キムチ30g'])], daily: { '2026-12-15': { date: '2026-12-15', steps: 5000 } } })
    saveData(st, d)
    const { data: loaded, warning } = loadData(st)
    expect(warning).toBeUndefined()
    expect(loaded.meals).toEqual(d.meals)
    expect(loaded.daily).toEqual(d.daily)
    expect(loaded.settings).toEqual(d.settings)
  })

  it('空のストレージでは初期データ', () => {
    expect(loadData(memoryStorage()).data.meals).toEqual([])
  })

  it('GUT QUEST（v1）形式のデータを移行し、食事と腸活の目標を保持する', () => {
    const st = memoryStorage()
    const m = meal('2026-12-15', ['納豆'])
    st.setItem(LEGACY_KEY, JSON.stringify({
      schemaVersion: 1, meals: [m],
      settings: { theme: 'dark', goals: { fiberG: 25, plantKindsPerDay: 8, plantKindsPerWeek: 30, fermentedServings: 1, wholeGrainG: 100 } },
      dex: { m04046: { firstSeen: '2026-12-15', seen: true } }, achievements: { 'first-meal': '2026-12-15' },
    }))
    const { data: d } = loadData(st)
    expect(d.schemaVersion).toBe(2)
    expect(d.meals).toEqual([m])
    expect(d.settings.goals.gut.fiberG).toBe(25)
    expect(d.settings.theme).toBe('dark')
    expect(d.settings.goals.sleep.targetHours).toBe(7) // 新しい項目は既定値
    expect(d.sleep).toEqual([])
    expect(d.achievements['first-meal']).toBe('2026-12-15')
  })

  it('壊れたデータは消さずに退避して警告する', () => {
    const st = memoryStorage()
    st.setItem(STORAGE_KEY, '{broken')
    const r = loadData(st)
    expect(r.warning).toBeTruthy()
    expect(Object.keys(st.dump()).some((k) => k.includes(':corrupt:'))).toBe(true)
  })

  it('JSONエクスポート→インポートで同じ内容に戻る', () => {
    const d = data({ meals: [meal('2026-12-15', ['納豆'])] })
    const back = importJson(exportJson(d))
    expect(back.meals).toEqual(d.meals)
    expect(back.settings).toEqual(d.settings)
  })

  it('不正なJSON・不正な形式は拒否する', () => {
    expect(() => importJson('not json')).toThrow(DataError)
    expect(() => importJson('{"meals":[]}')).toThrow(/schemaVersion/)
    expect(() => importJson(JSON.stringify({ schemaVersion: 2, meals: [{ id: 'x', date: 'bad', items: [] }] }))).toThrow(DataError)
    expect(() => importJson(JSON.stringify({ schemaVersion: 99 }))).toThrow(/新しいバージョン/)
  })

  it('設定の不足キーは既定値で補う', () => {
    const d = importJson(JSON.stringify({ schemaVersion: 2, meals: [], settings: { goals: { sleep: { targetHours: 8 } } } }))
    expect(d.settings.goals.sleep.targetHours).toBe(8)
    expect(d.settings.goals.sleep.minHours).toBe(6)
    expect(d.settings.goals.activity.steps).toBe(8000)
  })
})

describe('横断分析', () => {
  it('ピアソン相関係数', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1)
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1)
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull()
  })

  it('翌日の値と組み合わせ（lag=1）、データが少ないと係数を出さない', () => {
    const days: Record<string, { date: string; steps: number; weightKg: number }> = {}
    for (let i = 1; i <= 9; i++) {
      const k = `2026-12-0${i}`
      days[k] = { date: k, steps: 1000 * i, weightKg: 70 - i * 0.1 }
    }
    const d = data({ daily: days })
    const ctx = { data: d, days: computeAllDays(d, '2026-12-09') }
    const dates = Object.keys(days)
    const r = pairs(dates, METRIC_BY_ID.steps, METRIC_BY_ID.weight, 1, ctx)
    expect(r.pts).toHaveLength(8) // 最終日の翌日はデータなし
    expect(r.pts[0]).toEqual({ date: '2026-12-01', x: 1000, y: 69.8 })
    expect(r.r).toBeCloseTo(-1)
    const few = pairs(dates.slice(0, 4), METRIC_BY_ID.steps, METRIC_BY_ID.weight, 0, ctx)
    expect(few.r).toBeNull()
    expect(describeR(few.r, few.pts.length)).toContain('計算していません')
    expect(describeR(-0.95, 8)).toContain('負の強い相関')
    expect(describeR(0.1, 40)).toContain('ほとんど見られません')
  })
})

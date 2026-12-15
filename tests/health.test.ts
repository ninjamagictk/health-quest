import { describe, expect, it } from 'vitest'
import { DEFAULT_GOALS, POINTS } from '../src/domain/config'
import { evaluateActivity, evaluateLifestyle, evaluateSleep, evaluateStrength } from '../src/domain/health'
import { computeAllDays, computeDay, computeGame, computeStreak } from '../src/domain/engine'
import type { DailyLog, SleepLog, Workout } from '../src/domain/types'
import { DEFAULT_HABITS } from '../src/storage/schema'
import { data, meal } from './helpers'

const G = DEFAULT_GOALS
const sleep = (date: string, bed: string, wake: string, quality: SleepLog['quality'] = null): SleepLog => ({
  id: `${date}-${bed}`, date, bedTime: bed, wakeTime: wake, quality, createdAt: '',
})
const lift = (date: string): Workout => ({
  id: `w-${date}`, date, createdAt: '',
  strength: [{ exercise: 'スクワット', weightKg: 60, reps: 10, sets: 3 }], cardio: [],
})
const dmap = (logs: DailyLog[]) => new Map(logs.map((l) => [l.date, l]))

describe('睡眠', () => {
  it('日付をまたぐ睡眠時間を計算する（23:30→6:30 = 7時間）', () => {
    const r = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-14T23:30', '2026-12-15T06:30')], G)
    expect(r.headline).toBe('7時間')
    expect(r.score).toBe(100)
    expect(r.points).toBe(POINTS.sleep.record + POINTS.sleep.durationGoal)
  })

  it('目標より長く寝ても追加ポイントはなく、短い睡眠でマイナスにもならない', () => {
    const long = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-14T21:00', '2026-12-15T08:00', 3)], G)
    const goal = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-14T23:00', '2026-12-15T06:00', 3)], G)
    expect(long.points).toBe(goal.points)
    const short = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-15T02:00', '2026-12-15T06:00', 2)], G)
    expect(short.points).toBeGreaterThanOrEqual(0)
    expect(short.score!).toBeLessThan(goal.score!)
    expect(short.notes[0]).toContain('6時間未満')
  })

  it('自己評価を重み付けして反映する', () => {
    const lo = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-14T23:00', '2026-12-15T06:00', 1)], G)
    const hi = evaluateSleep('2026-12-15', [sleep('2026-12-15', '2026-12-14T23:00', '2026-12-15T06:00', 5)], G)
    expect(lo.score).toBe(60)
    expect(hi.score).toBe(100)
  })

  it('記録がなければ null（減点しない）', () => {
    expect(evaluateSleep('2026-12-15', [], G).score).toBeNull()
  })
})

describe('筋トレ', () => {
  it('週単位で評価し、実施しない日も減点しない', () => {
    const w = [lift('2026-12-14')]
    const mon = evaluateStrength('2026-12-14', w, dmap([]), G)
    const tue = evaluateStrength('2026-12-15', w, dmap([]), G)
    expect(mon.score).toBe(50)
    expect(tue.score).toBe(50) // 翌日も直近7日で評価、下がらない
    expect(tue.points).toBe(0)
  })

  it('目標+1回を超えたセッションはポイントなし（過度な運動を誘発しない）', () => {
    const w = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map(lift)
    expect(evaluateStrength('2026-12-12', w, dmap([]), G).points).toBe(POINTS.strength.session) // 3回目 = 目標2+1
    const fourth = evaluateStrength('2026-12-13', w, dmap([]), G)
    expect(fourth.points).toBe(0)
    expect(fourth.notes.join()).toContain('休養')
    expect(fourth.score).toBe(100)
  })

  it('休息日を記録すると評価される', () => {
    const r = evaluateStrength('2026-12-15', [], dmap([{ date: '2026-12-15', restDay: true }]), G)
    expect(r.points).toBe(POINTS.strength.restDay)
    expect(r.headline).toBe('休息日')
  })
})

describe('活動量・生活習慣', () => {
  it('歩数は目標で頭打ち', () => {
    const a = evaluateActivity('2026-12-15', [], dmap([{ date: '2026-12-15', steps: 8000 }]), G)
    const b = evaluateActivity('2026-12-15', [], dmap([{ date: '2026-12-15', steps: 30000 }]), G)
    expect(a.points).toBe(b.points)
  })

  it('水分と習慣', () => {
    const r = evaluateLifestyle('2026-12-15', dmap([{ date: '2026-12-15', waterMl: 1200, habits: { 'morning-light': true, stretch: false } }]), DEFAULT_HABITS, G)
    expect(r.score).toBe(Math.round(((1 + 1 / 3) / 2) * 100))
    expect(evaluateLifestyle('2026-12-16', dmap([]), DEFAULT_HABITS, G).score).toBeNull()
  })
})

describe('日別集計・日付の切り替わり', () => {
  it('総合は記録のあるステータスだけの平均。未記録日は0点にならない', () => {
    const d = data({ meals: [meal('2026-12-15', ['納豆'])], sleep: [sleep('2026-12-15', '2026-12-14T23:00', '2026-12-15T06:00')] })
    const r = computeDay('2026-12-15', d)
    const recorded = Object.values(r.statuses).filter((s) => s.score != null)
    expect(recorded.map((s) => s.id).sort()).toEqual(['gut', 'nutrition', 'sleep'])
    const empty = computeDay('2026-12-16', d)
    expect(empty.overall).toBeNull()
    expect(empty.points).toBe(0)
  })

  it('日付が変わると「今日」は新しい日として0から始まり、前日の記録は前日に残る', () => {
    const d = data({ meals: [meal('2026-12-15', ['納豆', 'ごはん1杯'])] })
    const before = computeAllDays(d, '2026-12-15')
    const after = computeAllDays(d, '2026-12-16')
    expect(before.get('2026-12-15')!.gut.recorded).toBe(true)
    expect(after.get('2026-12-16')!.gut.recorded).toBe(false)
    expect(after.get('2026-12-15')!.points).toBe(before.get('2026-12-15')!.points)
  })

  it('連続記録: 今日未記録でも昨日まで続いていれば途切れない', () => {
    const d = data({ meals: ['2026-12-12', '2026-12-13', '2026-12-14'].map((k) => meal(k, ['納豆'])) })
    const s = computeStreak(computeAllDays(d, '2026-12-15'), '2026-12-15')
    expect(s).toEqual({ current: 3, best: 3, recordedToday: false })
    const s2 = computeStreak(computeAllDays(d, '2026-12-16'), '2026-12-16')
    expect(s2.current).toBe(0)
    expect(s2.best).toBe(3)
  })

  it('XPは各ステータスのポイントの合計＋チャレンジ報酬。実績が解除される', () => {
    const d = data({ meals: [meal('2026-12-15', ['納豆', 'キムチ30g'])], workouts: [lift('2026-12-15')] })
    const days = computeAllDays(d, '2026-12-15')
    const g = computeGame(d, days, '2026-12-15')
    const dayPoints = days.get('2026-12-15')!.points
    expect(g.totalXp).toBe(dayPoints + g.challengeXp)
    expect(g.newlyUnlocked).toEqual(expect.arrayContaining(['first-meal', 'first-workout']))
    expect(g.dex.map((e) => e.foodId).sort()).toEqual(['m04046', 'm06236'])
    expect(g.dex.every((e) => e.isNew)).toBe(true)
  })

  it('図鑑の回数・最終摂取日・累計ポイント', () => {
    const d = data({ meals: [meal('2026-12-14', ['納豆']), meal('2026-12-15', ['納豆1パック'])], dex: { m04046: { firstSeen: '2026-12-14', seen: true } } })
    const g = computeGame(d, computeAllDays(d, '2026-12-15'), '2026-12-15')
    const natto = g.dex.find((e) => e.foodId === 'm04046')!
    expect(natto).toMatchObject({ count: 2, firstDate: '2026-12-14', lastDate: '2026-12-15', isNew: false })
    expect(natto.points).toBeGreaterThan(0)
  })
})

/**
 * HEALTH QUEST 評価基準・ポイント設定（一元管理）
 *
 * ここにある「ポイント」「スコアの算出式」は、習慣を可視化して続けやすくするための
 * アプリ独自の指標であり、医学的に確立した数値ではありません。
 * 目標値の初期値は公的な指針を参考にしていますが、個人差があるため設定画面で変更できます。
 *
 * ゲーム設計上の安全ルール:
 *  - どのステータスもポイントは「目標達成」で頭打ち。目標を超えても追加ポイントは出ない
 *    （過度な運動・極端な食事制限・短時間睡眠を誘発しない）
 *  - マイナスポイントは存在しない。未記録日は「未記録」であり 0 点として扱わない
 *  - 休息日の記録も評価する
 */
import type { BalanceGroup, Goals } from './types'

export type StatusId = 'gut' | 'nutrition' | 'sleep' | 'strength' | 'activity' | 'lifestyle'

export const STATUS_META: Record<StatusId, { label: string; en: string; color: string; colorDark: string }> = {
  // 色はカテゴリ色の固定順（dataviz reference palette の slot 1〜6）。ラベルと常に併記する
  gut: { label: '腸活', en: 'GUT', color: '#00b894', colorDark: '#00a888' },
  nutrition: { label: '栄養', en: 'NUTRITION', color: '#f47230', colorDark: '#e76624' },
  sleep: { label: '睡眠', en: 'SLEEP', color: '#6a4ce2', colorDark: '#9887ef' },
  strength: { label: '筋トレ', en: 'STRENGTH', color: '#ec4647', colorDark: '#eb6263' },
  activity: { label: '活動量', en: 'ACTIVITY', color: '#257de0', colorDark: '#338ced' },
  lifestyle: { label: '生活習慣', en: 'LIFESTYLE', color: '#f2a600', colorDark: '#d28e05' },
}
export const STATUS_ORDER: StatusId[] = ['gut', 'nutrition', 'sleep', 'strength', 'activity', 'lifestyle']

export type GutStatusId = 'fiber' | 'diversity' | 'fermented' | 'wholeGrain' | 'balance'
export const GUT_STATUS_META: Record<GutStatusId, { label: string; en: string }> = {
  fiber: { label: '食物繊維', en: 'FIBER' },
  diversity: { label: '食品多様性', en: 'DIVERSITY' },
  fermented: { label: '発酵食品', en: 'FERMENTED' },
  wholeGrain: { label: '全粒穀物', en: 'WHOLE GRAIN' },
  balance: { label: '食生活バランス', en: 'BALANCE' },
}
export const GUT_STATUS_ORDER: GutStatusId[] = ['fiber', 'diversity', 'fermented', 'wholeGrain', 'balance']

/** 個人設定の目標値（全モジュール） */
export interface AllGoals {
  gut: Goals
  balanceTargets: Record<BalanceGroup, number>
  nutrition: {
    energyKcal: number
    proteinG: number
    fatPctMin: number
    fatPctMax: number
    carbPctMin: number
    carbPctMax: number
    saltMaxG: number
  }
  sleep: { targetHours: number; minHours: number; qualityWeight: number }
  strength: { sessionsPerWeek: number }
  activity: { steps: number; cardioMinPerWeek: number }
  lifestyle: { waterMl: number }
}

export const DEFAULT_GOALS: AllGoals = {
  gut: {
    fiberG: 20,
    plantKindsPerDay: 10,
    plantKindsPerWeek: 30,
    fermentedServings: 2,
    wholeGrainG: 150,
  },
  balanceTargets: { staple: 300, main: 150, side: 350, dairy: 200, fruit: 200 },
  nutrition: {
    energyKcal: 2000,
    proteinG: 60,
    fatPctMin: 20,
    fatPctMax: 30,
    carbPctMin: 50,
    carbPctMax: 65,
    saltMaxG: 7,
  },
  sleep: { targetHours: 7, minHours: 6, qualityWeight: 0.4 },
  strength: { sessionsPerWeek: 2 },
  activity: { steps: 8000, cardioMinPerWeek: 150 },
  lifestyle: { waterMl: 1200 },
}

/** 目標値プリセット（日本人の食事摂取基準2020年版・18〜64歳、身体活動レベルふつう を参考） */
export const NUTRITION_PRESETS = {
  male: { label: '男性（エネルギーは18〜29歳・活動ふつうの値）', fiberG: 21, proteinG: 65, energyKcal: 2650, saltMaxG: 7.5 },
  female: { label: '女性（エネルギーは18〜29歳・活動ふつうの値）', fiberG: 18, proteinG: 50, energyKcal: 2000, saltMaxG: 6.5 },
} as const

/** 目標値の根拠（設定画面に表示） */
export const GOAL_REFERENCES: Record<string, string> = {
  fiberG:
    '日本人の食事摂取基準（2020年版）の目標量は18〜64歳で男性21g以上・女性18g以上。初期値20gは中間的な値です。',
  plantKindsPerWeek:
    '「週30種類」は観察研究で話題になった数字をゲーム上のチャレンジとして採用したもので、医学的な必須基準ではありません。',
  plantKindsPerDay: '1日の植物性食品の種類数はアプリ独自の目安です。',
  fermentedServings: '発酵食品の摂取回数に公的な基準はありません。アプリ独自の目安です。',
  wholeGrainG:
    '全粒穀物の摂取量に日本の公的基準はありません。ごはん1杯（150g）相当をアプリ独自の目安にしています。',
  balance:
    '野菜350g・果物200gは健康日本21の目標値を参考、他は食事バランスガイドを参考にしたアプリ独自の簡易基準です。',
  energyKcal: '推定エネルギー必要量は年齢・性別・身体活動量で大きく異なります。必ずご自身に合わせて設定してください。',
  proteinG: '日本人の食事摂取基準（2020年版）の推奨量は18〜64歳で男性65g・女性50g。',
  pfc: '脂質20〜30%・炭水化物50〜65%（エネルギー比）は日本人の食事摂取基準（2020年版）の目標量です。',
  saltMaxG: '食塩相当量の目標量（2020年版）は男性7.5g未満・女性6.5g未満。',
  sleep:
    '健康づくりのための睡眠ガイド2023では、成人はおおむね6時間以上を目安に必要な睡眠時間を確保することが推奨されています。必要な睡眠時間には個人差があります。',
  strength: '健康づくりのための身体活動・運動ガイド2023では、筋力トレーニングを週2〜3日行うことが推奨されています。',
  steps:
    '同ガイド2023では成人は1日60分以上の歩行相当の身体活動（約8,000歩以上）が目安。高齢者は約6,000歩以上。',
  cardio: 'WHOの身体活動ガイドライン（2020）は成人に中強度の有酸素運動を週150〜300分を推奨しています。',
  water: '厚生労働省「健康のため水を飲もう」推進運動では、飲み水として1日約1.2Lが目安とされています。',
}

/**
 * ポイント表（ゲーム用の独自値）。
 * 日ごとの獲得ポイントは各ステータスの capPerDay で頭打ち。
 */
export const POINTS = {
  gut: {
    fiberPerGram: 2,
    legumeItem: 4, // 豆類を20g以上（1日1食品につき1回）
    legumeMinG: 20,
    plantKindNew: 3, // その日初めての植物の種類
    fermentedServing: 6,
    fermentedNewKind: 2,
    wholeGrainPer10g: 1, // 全粒穀物換算10gごと
    balanceGroupHalf: 3, // バランス区分ごと、目安の50%以上
    capPerStatus: { fiber: 50, diversity: 45, fermented: 25, wholeGrain: 20, balance: 15 },
    goalHalfBonus: 5,
    goalFullBonus: 10,
  },
  nutrition: { perComponentInRange: 4, recordBonus: 2, capPerDay: 30 },
  sleep: { record: 5, durationGoal: 10, qualityGood: 5, capPerDay: 20 },
  strength: { session: 15, restDay: 5, capPerDay: 15 },
  activity: { stepsHalf: 5, stepsFull: 10, cardioPer10Min: 2, cardioCapPerDay: 10, capPerDay: 20 },
  lifestyle: { waterGoal: 5, waterRecord: 2, perHabit: 3, capPerDay: 20 },
  weeklyChallengeReward: 50,
} as const

/** 全粒穀物の換算係数（アプリ独自基準） */
export const GRAIN_FACTOR = { whole: 1, partial: 0.5, refined: 0 } as const

/** レベル: Lv n に必要な累計XP = 50 × n × (n − 1) */
export function levelFromXp(xp: number): { level: number; current: number; next: number; progress: number } {
  let level = 1
  while (50 * (level + 1) * level <= xp) level++
  const base = 50 * level * (level - 1)
  const next = 50 * (level + 1) * level
  return { level, current: xp - base, next: next - base, progress: (xp - base) / (next - base) }
}

export const DISCLAIMER_SCORE =
  'スコアとポイントは食習慣・生活習慣を振り返るためのアプリ独自の指標です。医学的な評価や診断ではありません。'
export const DISCLAIMER_GUT =
  '食事記録から腸内細菌の種類や量を判定することはできません。発酵食品を食べたことは腸内細菌の変化を意味しません。'
export const DISCLAIMER_CORRELATION =
  '相関は「一緒に変動している」ことを示すだけで、因果関係（一方が他方の原因であること）を示しません。記録の偏り・他の要因・偶然の影響も受けます。'

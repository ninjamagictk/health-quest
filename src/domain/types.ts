/** 成分表の値の品質: m=収載値, e=成分表上の推定値(括弧付き), tr=微量, na=未測定 */
export type ValueQuality = 'm' | 'e' | 'tr' | 'na'
export type NutrientValue = [number | null, ValueQuality]

export type NutrientKey = 'energyKcal' | 'protein' | 'fat' | 'carbohydrate' | 'fiberTotal' | 'salt'

export type BalanceGroup = 'staple' | 'main' | 'side' | 'dairy' | 'fruit'
export type GrainType = 'whole' | 'partial' | 'refined'

export interface FoodSource {
  code: string
  officialName: string
  group: string
  groupName: string
}

export interface CompositeComponent {
  foodId: string | null
  ratio: number
  label?: string
}

export interface Food {
  id: string
  kind: 'mext' | 'composite'
  name: string
  aliases: string[]
  category: string
  dexCategory: string
  /** 植物性食品の多様性キー。同じキー＝同じ植物として1種類に数える。null=植物性の多様性に数えない */
  diversityKey: string | null
  fermented: { minG: number } | null
  grainType: GrainType | null
  legume: boolean
  balanceGroup: BalanceGroup | null
  servingG: number
  units: Record<string, number>
  density: number
  source?: FoodSource
  per100g?: Record<NutrientKey, NutrientValue>
  components?: CompositeComponent[]
  /** 成分表「調理済み流通食品類」の料理（具材は植物の種類数に数えない） */
  dish?: boolean
  note?: string
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'

/**
 * 量の確からしさ
 *  entered   : ユーザーがg（重量）で入力した値
 *  converted : 単位（個・杯など）から目安重量で換算した推定値
 *  assumed   : 量が不明なため標準量を仮置きした推定値
 */
export type AmountStatus = 'entered' | 'converted' | 'assumed'

export interface ItemNutrition {
  /** 値 / null=不明。partial=一部の成分が未測定で合計が過小の可能性 */
  values: Partial<Record<NutrientKey, number | null>>
  quality: Partial<Record<NutrientKey, 'measured' | 'estimated' | 'unknown' | 'partial'>>
}

export interface MealItem {
  id: string
  /** 食品DBのID。null=未登録の食品（栄養情報なし） */
  foodId: string | null
  /** 表示名（未登録食品の場合は入力されたテキスト） */
  name: string
  rawText?: string
  amount: number | null
  unit: string
  grams: number | null
  amountStatus: AmountStatus
  /** 保存時点の栄養情報スナップショット（エクスポート用。スコア計算は常に最新DBから行う） */
  nutrition?: ItemNutrition
}

export interface Meal {
  id: string
  date: string // YYYY-MM-DD (ローカル日付)
  mealType: MealType
  items: MealItem[]
  sourceText?: string
  createdAt: string
  updatedAt: string
}

export interface Goals {
  fiberG: number
  plantKindsPerDay: number
  plantKindsPerWeek: number
  fermentedServings: number
  wholeGrainG: number
}

// ───────── HEALTH QUEST 拡張 ─────────

export interface SleepLog {
  id: string
  /** 起床した日（この日の睡眠として集計） YYYY-MM-DD */
  date: string
  /** 就寝・起床（ローカル時刻 "YYYY-MM-DDTHH:mm"） */
  bedTime: string
  wakeTime: string
  /** 睡眠の自己評価 1〜5 */
  quality: 1 | 2 | 3 | 4 | 5 | null
  note?: string
  createdAt: string
}

export interface StrengthSet {
  exercise: string
  weightKg: number | null
  reps: number
  sets: number
}

export interface CardioEntry {
  kind: string
  minutes: number
  intensity: 'light' | 'moderate' | 'vigorous'
}

export interface Workout {
  id: string
  date: string
  strength: StrengthSet[]
  cardio: CardioEntry[]
  note?: string
  createdAt: string
}

export interface HabitDef {
  id: string
  label: string
  active: boolean
}

/** 1日1件の生活ログ。すべて任意（未入力＝未記録） */
export interface DailyLog {
  date: string
  steps?: number | null
  waterMl?: number | null
  weightKg?: number | null
  /** お通じの自己評価 1〜5 */
  bowel?: 1 | 2 | 3 | 4 | 5 | null
  /** 日常活動（家事・通勤など）分 */
  dailyActivityMin?: number | null
  /** 休息日として記録 */
  restDay?: boolean
  habits?: Record<string, boolean>
  note?: string
}

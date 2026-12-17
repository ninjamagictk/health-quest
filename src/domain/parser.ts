import { matchFood, searchFoods, type MatchKind } from './foodDb'
import type { MealItem, MealType } from './types'
import { normalizeUnit, resolveGrams } from './units'
import { uid } from './id'

export interface DraftItem extends MealItem {
  matchKind: MatchKind
  suggestions: string[]
  note?: string
}

export interface ParsedMeal {
  mealType: MealType
  mealTypeDetected: boolean
  items: DraftItem[]
}

const MEAL_LABELS: [RegExp, MealType][] = [
  [/^(朝食|朝ごはん|朝ご飯|朝飯|あさごはん|モーニング|朝)/, 'breakfast'],
  [/^(昼食|昼ごはん|昼ご飯|昼飯|ひるごはん|ランチ|お昼|昼)/, 'lunch'],
  [/^(夕食|夕飯|夕ごはん|夕ご飯|晩ごはん|晩ご飯|晩飯|夜ごはん|夜ご飯|ディナー|夕|夜|晩)/, 'dinner'],
  [/^(間食|おやつ|軽食|補食|スナック)/, 'snack'],
]

export const MEAL_TYPE_LABEL: Record<MealType, string> = {
  breakfast: '朝食',
  lunch: '昼食',
  dinner: '夕食',
  snack: '間食',
}

export function defaultMealType(now: Date): MealType {
  const h = now.getHours()
  if (h >= 4 && h < 11) return 'breakfast'
  if (h >= 11 && h < 16) return 'lunch'
  if (h >= 16 && h < 23) return 'dinner'
  return 'snack'
}

const UNIT_WORDS = [
  'キログラム', 'ミリリットル', 'グラム', 'パック', 'カップ', 'つまみ', '切れ', 'かけ',
  'kg', 'ml', 'mL', 'cc', 'g', 'G',
  '個', 'こ', '本', '枚', '杯', '膳', '切', '片', '房', '袋', '缶', '丁', '玉', '束', '株', '粒', '皿', '椀', '尾', '少々', '茶碗',
]
const UNIT_RE = UNIT_WORDS.map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
const KANJI_NUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
const NUM = String.raw`(\d+(?:\.\d+)?(?:\/\d+)?|[一二三四五六七八九十])`

function toNumber(s: string): number {
  if (s in KANJI_NUM) return KANJI_NUM[s]
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number)
    return b ? a / b : NaN
  }
  return Number(s)
}

/** 1品目のテキストから「名前・量・単位」を取り出す */
export function extractQuantity(text: string): { name: string; amount: number | null; unit: string } {
  let s = text.normalize('NFKC').trim()
  let amount: number | null = null
  let unit = ''

  const spoon = new RegExp(String.raw`(大さじ|小さじ)\s*(` + NUM.slice(1, -1) + String.raw`|半)?(杯)?`)
  const qtyUnit = new RegExp(NUM + String.raw`\s*(` + UNIT_RE + String.raw`)?(分)?`, 'g')
  const halfUnit = new RegExp(String.raw`半(` + UNIT_RE + ')')

  const sp = spoon.exec(s)
  if (sp) {
    unit = sp[1]
    amount = sp[2] ? (sp[2] === '半' ? 0.5 : toNumber(sp[2])) : 1
    s = s.replace(sp[0], ' ')
  } else {
    // 最後に出てくる「数値(+単位)」を量とみなす（例: 「1/2個」「150g」「二杯」）
    const all = [...s.matchAll(qtyUnit)]
    const m = all.length ? all[all.length - 1] : null
    if (m) {
      amount = toNumber(m[1])
      unit = m[2] ?? ''
      s = s.slice(0, m.index) + ' ' + s.slice(m.index! + m[0].length)
    } else {
      const hu = halfUnit.exec(s)
      if (hu) {
        amount = 0.5
        unit = hu[1]
        s = s.replace(hu[0], ' ')
      } else if (/半分/.test(s) || /半$/.test(s)) {
        amount = 0.5
        s = s.replace(/半分|半$/, ' ')
      }
    }
  }
  if (amount != null && !Number.isFinite(amount)) amount = null
  if (/少々|ひとつまみ/.test(s)) {
    s = s.replace(/少々|ひとつまみ/, ' ')
  }

  const name = s
    .replace(/(約|およそ|大体|だいたい)/g, '')
    .replace(/(くらい|ぐらい|程度|ほど|前後)/g, '')
    .replace(/[×xX*]\s*$/, '')
    .replace(/^[のを\s]+|[のを\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { name, amount, unit: unit ? normalizeUnit(unit) : '' }
}

export function buildItem(text: string): DraftItem {
  const { name, amount, unit } = extractQuantity(text)
  const { food, kind } = matchFood(name)
  const r = resolveGrams(food ?? undefined, amount, unit)
  const isWeight = unit === 'g' || unit === 'kg'
  const item: DraftItem = {
    id: uid(),
    foodId: food?.id ?? null,
    name: food ? food.name : name || text.trim(),
    rawText: text.trim(),
    amount: amount ?? (food ? food.servingG : null),
    unit: amount == null ? 'g' : unit || (food ? Object.keys(food.units)[0] ?? 'g' : ''),
    grams: r.grams,
    amountStatus: isWeight ? 'entered' : r.status,
    matchKind: kind,
    suggestions: food ? [] : searchFoods(name, 5).map((f) => f.id),
    note: r.note,
  }
  // 単位を付けずに数値だけ入力し、目安単位がない場合などは仮置き量に合わせる
  if (item.amountStatus === 'assumed' && food) {
    item.amount = food.servingG
    item.unit = 'g'
  }
  return item
}

/**
 * 食事テキストを解析する。
 * 「朝食：大麦ご飯150g、納豆1パック。昼食：そば」のように複数の食事区分を含んでもよい。
 */
export function parseMealText(text: string, now: Date = new Date()): ParsedMeal[] {
  const t = text.normalize('NFKC').trim()
  if (!t) return []
  // 食事区分ラベルの位置で分割
  const labelRe = /(?:^|[\n。．.、,]\s*)(朝食|朝ごはん|朝ご飯|昼食|昼ごはん|昼ご飯|ランチ|夕食|夕飯|夕ごはん|夕ご飯|晩ごはん|晩ご飯|夜ごはん|夜ご飯|ディナー|間食|おやつ|朝|昼|夜|晩)\s*[:：]/g
  const marks = [...t.matchAll(labelRe)].map((m) => ({ index: m.index! + m[0].indexOf(m[1]), label: m[1] }))
  const segments: { label: string | null; body: string }[] = []
  if (marks.length === 0) segments.push({ label: null, body: t })
  else {
    if (marks[0].index > 0) segments.push({ label: null, body: t.slice(0, marks[0].index) })
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].index : t.length
      segments.push({ label: m.label, body: t.slice(m.index, end).replace(/^[^:：]*[:：]/, '') })
    })
  }

  const result: ParsedMeal[] = []
  for (const seg of segments) {
    let mealType: MealType = defaultMealType(now)
    let detected = false
    if (seg.label) {
      for (const [re, mt] of MEAL_LABELS) if (re.test(seg.label)) { mealType = mt; detected = true; break }
    }
    const items = seg.body
      .split(/[、,，・\n\/／;；。．+＋]|\s{2,}/)
      .map((p) => p.trim())
      .filter((p) => p && /[^\s\d.]/.test(p))
      .map(buildItem)
    if (items.length) result.push({ mealType, mealTypeDetected: detected, items })
  }
  return result
}

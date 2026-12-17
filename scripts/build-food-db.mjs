#!/usr/bin/env node
/**
 * 成分表CSV + キュレーション定義 → src/data/foods.generated.json
 *
 * 成分表の表記はそのまま意味を保って変換する：
 *   "12.3"   → [12.3, 'm']   収載値
 *   "(12.3)" → [12.3, 'e']   成分表上の推定値（括弧付き）
 *   "Tr"     → [0, 'tr']     微量（最小記載量未満）
 *   "(Tr)"   → [0, 'tr']
 *   ""/"-"   → [null, 'na']  未測定（値を作らない）
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { curatedFoods, compositeFoods } from './food-curation.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const csvPath = resolve(root, 'data/source/jp-food-composition-2023-8th-edition.csv')
const outPath = resolve(root, 'src/data/foods.generated.json')

/** 栄養素キー → CSV列名。ここに追加すれば栄養素を拡張できる */
const NUTRIENT_COLUMNS = {
  energyKcal: 'エネルギー（kcal）',
  protein: 'たんぱく質（g）',
  fat: '脂質（g）',
  carbohydrate: '炭水化物（g）',
  fiberTotal: '食物繊維総量（g）',
  salt: '食塩相当量（g）',
}

const GROUP_NAMES = {
  '01': '穀類', '02': 'いも及びでん粉類', '03': '砂糖及び甘味類', '04': '豆類', '05': '種実類',
  '06': '野菜類', '07': '果実類', '08': 'きのこ類', '09': '藻類', '10': '魚介類', '11': '肉類',
  '12': '卵類', '13': '乳類', '14': '油脂類', '15': '菓子類', '16': 'し好飲料類', '17': '調味料及び香辛料類',
  '18': '調理済み流通食品類',
}

function parseCsv(text) {
  const rows = []
  let row = [], field = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false }
      else field += c
    } else if (c === '"') inQ = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = '' }
    else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

export function parseValue(raw) {
  const s = (raw ?? '').trim()
  if (s === '' || s === '-' || s === '－') return [null, 'na']
  if (s === 'Tr' || s === '(Tr)') return [0, 'tr']
  const est = /^\((.+)\)$/.exec(s)
  if (est) {
    const n = Number(est[1])
    if (Number.isFinite(n)) return [n, 'e']
    return [null, 'na']
  }
  const n = Number(s)
  if (Number.isFinite(n)) return [n, 'm']
  throw new Error(`Unrecognised cell value: "${s}"`)
}

const [header, ...body] = parseCsv(readFileSync(csvPath, 'utf8')).filter((r) => r.length > 1)
const idx = Object.fromEntries(header.map((h, i) => [h, i]))
for (const col of Object.values(NUTRIENT_COLUMNS)) if (!(col in idx)) throw new Error(`Missing column ${col}`)
const byCode = new Map(body.map((r) => [r[idx['食品番号']], r]))

const ids = new Set()
const foods = []
for (const c of curatedFoods) {
  const r = byCode.get(c.code)
  if (!r) throw new Error(`食品番号 ${c.code} (${c.name}) が成分表にありません`)
  if (ids.has(c.id)) throw new Error(`duplicate id ${c.id}`)
  ids.add(c.id)
  const nutrients = {}
  for (const [k, col] of Object.entries(NUTRIENT_COLUMNS)) nutrients[k] = parseValue(r[idx[col]])
  const group = r[idx['食品群']]
  foods.push({
    id: c.id,
    kind: 'mext',
    name: c.name,
    aliases: c.aliases,
    category: c.cat,
    dexCategory: c.dex,
    diversityKey: c.div ?? null,
    fermented: c.ferm ?? null,
    grainType: c.grain ?? null,
    legume: Boolean(c.legume),
    balanceGroup: c.bal === undefined ? null : c.bal,
    servingG: c.serving,
    units: c.units ?? {},
    density: c.density ?? 1,
    source: {
      code: c.code,
      officialName: r[idx['食品名']].replace(/　/g, ' '),
      group,
      groupName: GROUP_NAMES[group] ?? '',
    },
    per100g: nutrients,
    ...(c.dish ? { dish: true } : {}),
    ...(c.note ? { note: c.note } : {}),
  })
}
for (const c of compositeFoods) {
  if (ids.has(c.id)) throw new Error(`duplicate id ${c.id}`)
  for (const comp of c.components) if (comp.foodId && !ids.has(comp.foodId)) throw new Error(`${c.id}: unknown component ${comp.foodId}`)
  const sum = c.components.reduce((a, x) => a + x.ratio, 0)
  if (Math.abs(sum - 1) > 1e-6) throw new Error(`${c.id}: ratios sum to ${sum}`)
  ids.add(c.id)
  foods.push({
    id: c.id,
    kind: 'composite',
    name: c.name,
    aliases: c.aliases,
    category: c.cat,
    dexCategory: c.dex,
    diversityKey: null,
    fermented: null,
    grainType: null,
    legume: false,
    balanceGroup: c.bal ?? null,
    servingG: c.serving,
    units: c.units ?? {},
    density: 1,
    components: c.components,
    note: c.note,
  })
}

// 別名の重複チェック（同じ別名が別食品に付くと認識が曖昧になる）
const aliasOwner = new Map()
for (const f of foods) for (const a of [f.name, ...f.aliases]) {
  const prev = aliasOwner.get(a)
  if (prev && prev !== f.id) throw new Error(`alias "${a}" used by ${prev} and ${f.id}`)
  aliasOwner.set(a, f.id)
}

const out = {
  meta: {
    dbVersion: '2023-8th-supplement/curation-1',
    source: '文部科学省「日本食品標準成分表（八訂）増補2023年」',
    sourceNote:
      '数値は成分表の可食部100g当たりの値。GUT QUESTでは必要な列のみ抽出して利用（加工あり）。政府の刊行物として提示するものではありません。',
    csvCredit: 'CSV化: shokuhin-seibun.cc（CC BY 4.0）',
    nutrients: Object.keys(NUTRIENT_COLUMNS),
  },
  foods,
}
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(out) + '\n')
console.log(`foods.generated.json: ${foods.length} foods (${curatedFoods.length} MEXT + ${compositeFoods.length} composite)`)
if (process.argv.includes('--list')) for (const f of foods) if (f.source) console.log(f.source.code, f.name, '←', f.source.officialName, JSON.stringify(f.per100g.fiberTotal))

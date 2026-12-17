import { useMemo, useState } from 'react'
import { computeNutrition, foods, getFood, NUTRIENT_LABELS, searchFoods } from '../domain/foodDb'
import { MEAL_TYPE_LABEL, parseMealText, defaultMealType, type DraftItem } from '../domain/parser'
import { resolveGrams, unitOptions } from '../domain/units'
import { uid } from '../domain/id'
import type { Food, Meal, MealItem, MealType } from '../domain/types'
import { AmountBadge, Icon, Sheet } from './common'
import { useStore } from '../state/store'
import { describeItems, frequentFoods, lastMealOfType, recentMeals, toTemplateItem, type MealTemplate, type TemplateItem } from '../domain/quick'
import { formatJa } from '../domain/dates'

type EditItem = DraftItem

export function toEditItem(it: MealItem): EditItem {
  return { ...it, matchKind: it.foodId ? 'exact' : 'none', suggestions: [], note: undefined }
}

/** 量・単位・食品を変更したときに重量と推定区分を再計算 */
export function recompute(it: EditItem, patch: Partial<EditItem>): EditItem {
  const next = { ...it, ...patch }
  const food = getFood(next.foodId)
  const r = resolveGrams(food, next.amount, next.unit)
  return { ...next, grams: r.grams, amountStatus: r.status, note: r.note }
}

export function finalizeItems(items: EditItem[]): MealItem[] {
  return items.map(({ matchKind: _m, suggestions: _s, note: _n, ...it }) => ({
    ...it,
    nutrition: computeNutrition(getFood(it.foodId), it.grams, it.amountStatus !== 'entered'),
  }))
}

const MEAL_OPTIONS = (Object.keys(MEAL_TYPE_LABEL) as MealType[]).map((v) => ({ value: v, label: MEAL_TYPE_LABEL[v] }))

export function MealEditor({ initial, today, onSave, onDelete, onSaveMany }: {
  initial?: Meal
  today: string
  onSave: (m: Meal) => void
  onSaveMany?: (ms: Meal[]) => void
  onDelete?: () => void
}) {
  const [date, setDate] = useState(initial?.date ?? today)
  const [mealType, setMealType] = useState<MealType>(initial?.mealType ?? defaultMealType(new Date()))
  const [text, setText] = useState('')
  const [items, setItems] = useState<EditItem[]>(initial ? initial.items.map(toEditItem) : [])
  const [extra, setExtra] = useState<{ mealType: MealType; items: EditItem[] }[]>([])
  const [picker, setPicker] = useState<{ index: number | 'new' } | null>(null)

  const analyze = () => {
    const parsed = parseMealText(text)
    if (!parsed.length) return
    const [first, ...rest] = parsed
    if (first.mealTypeDetected) setMealType(first.mealType)
    setItems((cur) => [...cur, ...first.items])
    setExtra(rest.map((p) => ({ mealType: p.mealType, items: p.items })))
    setText('')
  }

  /** 過去の記録・いつもの食事から品目を追加（量も前回と同じ。重量と推定区分は再計算） */
  const addFromTemplate = (tis: TemplateItem[]) => {
    setItems((cur) => [...cur, ...tis.map((t) => recompute({
      id: uid(), foodId: t.foodId && getFood(t.foodId) ? t.foodId : null, name: t.name, amount: t.amount, unit: t.unit,
      grams: null, amountStatus: 'converted', matchKind: t.foodId ? 'exact' : 'none', suggestions: [],
    }, {}))])
  }

  const update = (i: number, patch: Partial<EditItem>) => setItems((cur) => cur.map((it, j) => (j === i ? recompute(it, patch) : it)))
  const remove = (i: number) => setItems((cur) => cur.filter((_, j) => j !== i))

  const pick = (food: Food | null, name?: string) => {
    if (!picker) return
    if (picker.index === 'new') {
      if (food) {
        const unit = Object.keys(food.units)[0]
        const base: EditItem = { id: uid(), foodId: food.id, name: food.name, amount: unit ? 1 : food.servingG, unit: unit ?? 'g', grams: null, amountStatus: 'converted', matchKind: 'exact', suggestions: [] }
        setItems((cur) => [...cur, recompute(base, {})])
      } else if (name) {
        setItems((cur) => [...cur, { id: uid(), foodId: null, name, amount: null, unit: 'g', grams: null, amountStatus: 'assumed', matchKind: 'none', suggestions: [] }])
      }
    } else {
      const i = picker.index
      setItems((cur) => cur.map((it, j) => {
        if (j !== i) return it
        if (!food) return recompute({ ...it, foodId: null, name: name ?? it.name }, {})
        const keepUnit = it.unit === 'g' || food.units[it.unit] != null
        return recompute(it, { foodId: food.id, name: food.name, unit: keepUnit ? it.unit : 'g', amount: keepUnit ? it.amount : it.grams ?? food.servingG, suggestions: [], matchKind: 'exact' })
      }))
    }
    setPicker(null)
  }

  const now = new Date().toISOString()
  const build = (mt: MealType, its: EditItem[], base?: Meal): Meal => ({
    id: base?.id ?? uid(), date, mealType: mt, items: finalizeItems(its), sourceText: base?.sourceText,
    createdAt: base?.createdAt ?? now, updatedAt: now,
  })
  const save = () => {
    const main = build(mealType, items, initial)
    if (extra.length && onSaveMany) onSaveMany([main, ...extra.filter((e) => e.items.length).map((e) => build(e.mealType, e.items))])
    else onSave(main)
    if (!initial) { setItems([]); setExtra([]) }
  }

  const unresolved = items.filter((i) => i.grams == null).length
  return (
    <div className="stack">
      <div className="grid2">
        <label className="field"><span>日付</span><input className="input" type="date" value={date} max="2100-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} data-testid="meal-date" /></label>
        <div className="field"><span>食事区分</span>
          <select className="input" value={mealType} onChange={(e) => setMealType(e.target.value as MealType)} data-testid="meal-type">
            {MEAL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>
      {!initial && <QuickAdd date={date} mealType={mealType} items={items} onAdd={addFromTemplate} />}
      <label className="field">
        <span>食べたものをテキストで入力</span>
        <textarea className="input" data-testid="meal-text" placeholder="例）朝食：大麦ご飯150g、納豆1パック、卵1個、キムチ30g" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="row">
        <button className="btn primary grow" onClick={analyze} disabled={!text.trim()} data-testid="analyze">食材を認識</button>
        <button className="btn" onClick={() => setPicker({ index: 'new' })}>検索して追加</button>
      </div>
      <div className="tiny">「、」や改行で区切ります。「カレーライス」「牛丼」「唐揚げ」などの料理名も使えます。量が書かれていない食材は標準量を<b>推定値</b>として仮置きします（必ず確認してください）。iPhoneではキーボードのマイクで音声入力もできます。</div>

      {items.length > 0 && (
        <div data-testid="items">
          <div className="section-title" style={{ marginTop: 6 }}><h2>認識結果（確認・修正）</h2><span className="sub">{items.length}品目</span></div>
          {items.map((it, i) => <ItemRow key={it.id} it={it} onChange={(p) => update(i, p)} onRemove={() => remove(i)} onPick={() => setPicker({ index: i })} onSuggest={(f) => pickDirect(i, f)} />)}
        </div>
      )}
      {extra.map((e, k) => (
        <div key={k} className="note">続けて「{MEAL_TYPE_LABEL[e.mealType]}」の{e.items.length}品目も認識しました（{e.items.map((i) => i.name).join('、')}）。保存すると別の食事として登録します。量は保存後に履歴から確認・修正できます。</div>
      ))}
      {unresolved > 0 && <div className="note warn">重量が不明な品目が{unresolved}件あります。g で量を入力するか、食品を選び直してください（不明なまま保存すると栄養計算に含めません）。</div>}
      {!initial && items.length > 0 && <SaveTemplate mealType={mealType} items={items} />}
      <div className="row">
        {onDelete && <button className="btn danger" onClick={onDelete}>この食事を削除</button>}
        <button className="btn primary grow" disabled={items.length === 0} onClick={save} data-testid="save-meal">{initial ? '変更を保存' : '記録する'}</button>
      </div>

      <FoodPicker open={picker != null} onClose={() => setPicker(null)} onPick={pick}
        initialQuery={picker && picker.index !== 'new' ? items[picker.index]?.rawText ?? items[picker.index]?.name : ''} />
    </div>
  )

  function pickDirect(i: number, f: Food) {
    setPicker(null)
    setItems((cur) => cur.map((it, j) => (j === i ? recompute(it, { foodId: f.id, name: f.name, suggestions: [], matchKind: 'exact', unit: it.unit && (it.unit === 'g' || f.units[it.unit] != null) ? it.unit : 'g', amount: it.amount ?? f.servingG }) : it)))
  }
}

function ItemRow({ it, onChange, onRemove, onPick, onSuggest }: { it: EditItem; onChange: (p: Partial<EditItem>) => void; onRemove: () => void; onPick: () => void; onSuggest: (f: Food) => void }) {
  const food = getFood(it.foodId)
  const n = useMemo(() => computeNutrition(food, it.grams, it.amountStatus !== 'entered'), [food, it.grams, it.amountStatus])
  const units = useMemo(() => {
    const u = unitOptions(food)
    return it.unit && !u.includes(it.unit) ? [...u, it.unit] : u
  }, [food, it.unit])
  return (
    <div className="item" data-testid="item">
      <div className="row between">
        <button className="name-btn grow" onClick={onPick} aria-label={`${it.name} の食品を選び直す`}>
          {it.name} <span className="tiny">›</span>
        </button>
        <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label={`${it.name} を削除`} onClick={onRemove} data-testid="remove-item"><Icon name="trash" /></button>
      </div>
      <div className="tiny" style={{ marginTop: 2 }}>
        {food ? <>{food.category}{food.source ? ` ・ 成分表 ${food.source.code} ${food.source.officialName}` : ' ・ 組み合わせ料理（推定）'}</> : <span className="badge unk">食品データなし</span>}
        {it.rawText && it.rawText !== it.name && <> ・ 入力「{it.rawText}」</>}
      </div>
      {!food && it.suggestions.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          <span className="tiny">もしかして:</span>
          {it.suggestions.map((id) => { const f = getFood(id)!; return <button key={id} className="chip" onClick={() => onSuggest(f)}>{f.name}</button> })}
        </div>
      )}
      <div className="qty">
        <input className="input num" type="number" inputMode="decimal" min={0} step="any" aria-label="量" data-testid="item-amount"
          value={it.amount ?? ''} onChange={(e) => onChange({ amount: e.target.value === '' ? null : Number(e.target.value) })} />
        <select className="input" aria-label="単位" value={it.unit} onChange={(e) => onChange({ unit: e.target.value })} data-testid="item-unit">
          {units.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <div className="small num" style={{ textAlign: 'right', minWidth: 64 }}>{it.grams == null ? '重量不明' : `${it.grams}g`}</div>
      </div>
      {food && it.matchKind === 'contains' && <div className="note warn" style={{ marginTop: 6 }} data-testid="partial-match">入力「{it.rawText}」の一部から「{food.name}」と認識しました。違う場合は名前をタップして選び直してください。</div>}
      {food?.note && <div className="tiny" style={{ marginTop: 4 }} data-testid="food-note">{food.note}</div>}
      <div className="row wrap" style={{ marginTop: 8 }}><AmountBadge status={it.amountStatus} />{it.note && <span className="tiny">{it.note}</span>}</div>
      <div className="nutri num">
        {(['energyKcal', 'protein', 'fiberTotal', 'salt'] as const).map((k) => (
          <span key={k}>{NUTRIENT_LABELS[k].label} {n.values[k] == null ? '不明' : `${n.values[k]}${NUTRIENT_LABELS[k].unit}`}{n.quality[k] === 'estimated' ? '（推定）' : n.quality[k] === 'partial' ? '（一部不明）' : ''}</span>
        ))}
      </div>
    </div>
  )
}

export function FoodPicker({ open, onClose, onPick, initialQuery = '' }: { open: boolean; onClose: () => void; onPick: (f: Food | null, name?: string) => void; initialQuery?: string }) {
  const [q, setQ] = useState('')
  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setQ(initialQuery)
  }
  const results = q.trim() ? searchFoods(q, 20) : foods.slice(0, 0)
  return (
    <Sheet open={open} onClose={onClose} title="食品を選ぶ">
      <input className="input" autoFocus placeholder="食品名で検索（例: ブロッコリー）" value={q} onChange={(e) => setQ(e.target.value)} data-testid="food-search" />
      <div style={{ marginTop: 10 }}>
        {results.map((f) => (
          <button key={f.id} className="list-row" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left' }} onClick={() => onPick(f)}>
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{f.name} {f.fermented && <span className="badge ferm">発酵</span>}</div>
              <div className="tiny">{f.category}{f.source ? ` ・ ${f.source.officialName}` : ' ・ 組み合わせ料理（推定）'}</div>
            </div>
          </button>
        ))}
        {q.trim() && (
          <div className="stack" style={{ marginTop: 12 }}>
            {results.length === 0 && <div className="empty">「{q}」は食品データにありません。</div>}
            <button className="btn ghost block" onClick={() => onPick(null, q.trim())}>「{q.trim()}」を食品データなしで記録する</button>
            <div className="tiny">食品データがない食材は栄養情報を推測で作らず「不明」として記録します（スコアには反映されません）。</div>
          </div>
        )}
      </div>
    </Sheet>
  )
}

// ───────── かんたん入力（いつもの食事・前回と同じ・よく食べる食品） ─────────
function QuickAdd({ date, mealType, items, onAdd }: { date: string; mealType: MealType; items: EditItem[]; onAdd: (t: TemplateItem[]) => void }) {
  const { data, today, commit } = useStore()
  const [manage, setManage] = useState(false)
  const frequent = useMemo(() => frequentFoods(data.meals, today), [data.meals, today])
  const last = useMemo(() => lastMealOfType(data.meals, mealType, date), [data.meals, mealType, date])
  const recent = useMemo(() => recentMeals(data.meals, 4).filter((m) => m.id !== last?.id).slice(0, 3), [data.meals, last])
  const templates = data.templates
  const added = new Set(items.map((i) => i.foodId))
  if (!templates.length && !last && !frequent.length) {
    return <div className="note" data-testid="quick-empty">記録した食事は次回から「前回と同じ」「よく食べる食品」としてワンタップで呼び出せます。よく食べる組み合わせは「いつもの食事」に登録できます。</div>
  }
  const removeTemplate = (t: MealTemplate) => {
    if (confirm(`「${t.name}」を削除しますか？`)) commit((d) => ({ ...d, templates: d.templates.filter((x) => x.id !== t.id) }), 'いつもの食事を削除しました')
  }
  return (
    <div className="card quick" data-testid="quick-add">
      {templates.length > 0 && (
        <div className="quick-sec">
          <div className="row between"><div className="quick-h">いつもの食事</div>
            <button className="link-btn tiny" onClick={() => setManage((v) => !v)}>{manage ? '完了' : '編集'}</button></div>
          <div className="chips">
            {templates.map((t) => manage
              ? <button key={t.id} className="chip danger" onClick={() => removeTemplate(t)} aria-label={`${t.name} を削除`}>✕ {t.name}</button>
              : <button key={t.id} className="chip" data-testid="template-chip" onClick={() => onAdd(t.items)} title={describeItems(t.items, 8)}>{t.name}</button>)}
          </div>
        </div>
      )}
      {last && (
        <div className="quick-sec">
          <button className="btn block quick-row" data-testid="same-as-last" onClick={() => onAdd(last.items.map(toTemplateItem))}>
            <span className="grow" style={{ textAlign: 'left' }}><b>前回の{MEAL_TYPE_LABEL[mealType]}と同じ</b><br /><span className="tiny">{formatJa(last.date)} ・ {describeItems(last.items)}</span></span>
            <span aria-hidden>＋</span>
          </button>
        </div>
      )}
      {recent.length > 0 && (
        <div className="quick-sec">
          <div className="quick-h">最近の食事</div>
          {recent.map((m) => (
            <button key={m.id} className="list-row quick-recent" onClick={() => onAdd(m.items.map(toTemplateItem))} data-testid="recent-meal">
              <span className="tiny nowrap">{formatJa(m.date)} {MEAL_TYPE_LABEL[m.mealType]}</span>
              <span className="grow ellipsis">{describeItems(m.items)}</span><span aria-hidden>＋</span>
            </button>
          ))}
        </div>
      )}
      {frequent.length > 0 && (
        <div className="quick-sec">
          <div className="quick-h">よく食べる食品 <span className="tiny">（前回と同じ量で追加）</span></div>
          <div className="chips">
            {frequent.map((f) => (
              <button key={f.foodId} className="chip" aria-pressed={added.has(f.foodId)} data-testid="frequent-chip" onClick={() => onAdd([f.last])}>
                {f.name.replace(/（.*?）/g, '')}{added.has(f.foodId) ? ' ✓' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function SaveTemplate({ mealType, items }: { mealType: MealType; items: EditItem[] }) {
  const { commit } = useStore()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  if (!open) {
    return <button className="btn ghost block" data-testid="open-save-template" onClick={() => { setName(`いつもの${MEAL_TYPE_LABEL[mealType]}`); setOpen(true) }}>この組み合わせを「いつもの食事」に登録</button>
  }
  const save = () => {
    const t: MealTemplate = { id: uid(), name: name.trim() || describeItems(items, 2), mealType, items: items.map(toTemplateItem), createdAt: new Date().toISOString() }
    commit((d) => ({ ...d, templates: [...d.templates, t] }), `「${t.name}」を登録しました`)
    setOpen(false)
  }
  return (
    <div className="card stack" style={{ padding: 12 }}>
      <label className="field"><span>名前（例: 平日の朝ごはん）</span>
        <input className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} data-testid="template-name" /></label>
      <div className="tiny">{describeItems(items, 8)}（量も含めて登録します）</div>
      <div className="row"><button className="btn" onClick={() => setOpen(false)}>やめる</button>
        <button className="btn primary grow" onClick={save} data-testid="save-template">登録する</button></div>
    </div>
  )
}

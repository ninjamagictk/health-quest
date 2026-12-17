import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { foods, getFood, NUTRIENT_KEYS, NUTRIENT_LABELS, foodDbMeta } from '../domain/foodDb'
import { formatJa } from '../domain/dates'
import type { DexEntry } from '../domain/engine'
import { Sheet } from './common'

const TABS = ['すべて', '野菜', '果物', '豆類', '穀物', '海藻', '発酵食品', 'ナッツ・種実類', 'きのこ', 'いも', '香辛料', '動物性食品', '料理', 'その他'] as const
type Tab = (typeof TABS)[number]

const inTab = (tab: Tab, cat: string, fermented: boolean) => tab === 'すべて' || (tab === '発酵食品' ? fermented : cat === tab)
const QUALITY = { m: '', e: '（成分表の推定値）', tr: '（微量 Tr）', na: '' }

export function Dex() {
  const { game, commit } = useStore()
  const [tab, setTab] = useState<Tab>('すべて')
  const [open, setOpen] = useState<DexEntry | null>(null)
  const [showLocked, setShowLocked] = useState(false)

  const list = game.dex.filter((e) => inTab(tab, e.dexCategory, e.fermented)).sort((a, b) => (a.isNew === b.isNew ? b.lastDate.localeCompare(a.lastDate) : a.isNew ? -1 : 1))
  const totalInTab = useMemo(
    () => foods.filter((f) => f.kind === 'mext' && inTab(tab, f.dexCategory, Boolean(f.fermented))),
    [tab],
  )
  const found = new Set(game.dex.map((e) => e.foodId))
  const locked = totalInTab.filter((f) => !found.has(f.id))

  const openEntry = (e: DexEntry) => {
    setOpen(e)
    if (e.isNew) commit((d) => ({ ...d, dex: { ...d.dex, [e.foodId]: { firstSeen: d.dex[e.foodId]?.firstSeen ?? e.firstDate, seen: true } } }))
  }
  const food = open ? getFood(open.foodId) : undefined

  return (
    <div>
      <h1 className="page">食品図鑑</h1>
      <div className="card row between">
        <div><div className="tiny">発見した食品</div><div style={{ fontSize: 24, fontWeight: 800 }} className="num" data-testid="dex-count">{game.dex.length}<span className="tiny"> 種類</span></div></div>
        <div className="tiny" style={{ textAlign: 'right' }}>NEW {game.dex.filter((e) => e.isNew).length}件<br />このカテゴリ {list.length}/{totalInTab.length}</div>
      </div>
      <div className="scroll-x section">
        <div className="chips">{TABS.map((t) => <button key={t} className="chip" aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
      </div>
      <div className="section">
        {list.length === 0 ? <div className="card empty">このカテゴリの食品はまだ記録されていません。</div> : (
          <div className="dex-grid">
            {list.map((e) => (
              <button key={e.foodId} className="dex-card" onClick={() => openEntry(e)} data-testid="dex-card">
                {e.isNew && <span className="badge new">NEW</span>}
                <div className="n">{e.name}</div>
                <div className="c">{e.dexCategory}{e.fermented ? ' ・ 発酵' : ''}</div>
                <div className="s num"><span>{e.count}回</span><span>{e.points}pt</span></div>
                <div className="tiny">最終 {formatJa(e.lastDate, false)}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="section">
        <button className="btn ghost block" onClick={() => setShowLocked((s) => !s)}>{showLocked ? '未発見を隠す' : `未発見の食品を見る（${locked.length}）`}</button>
        {showLocked && <div className="dex-grid" style={{ marginTop: 8 }}>{locked.map((f) => <div key={f.id} className="dex-card locked"><div className="n">{f.name}</div><div className="c">{f.dexCategory}</div></div>)}</div>}
      </div>
      <p className="disclaimer">累計ポイントは、その食品が各日の腸活ポイントに寄与した分（上限適用後）の合計です。食品の優劣を示すものではありません。</p>

      <Sheet open={open != null} onClose={() => setOpen(null)} title={open?.name}>
        {open && food && (
          <div className="stack">
            <div className="grid3">
              <div className="card"><div className="tiny">食べた回数</div><b className="num">{open.count}回</b></div>
              <div className="card"><div className="tiny">最終摂取日</div><b>{formatJa(open.lastDate, false)}</b></div>
              <div className="card"><div className="tiny">累計</div><b className="num">{open.points}pt</b></div>
            </div>
            <div className="card">
              <div className="tiny" style={{ fontWeight: 800, marginBottom: 6 }}>分類</div>
              <dl className="kv">
                <dt>アプリ分類</dt><dd>{food.category}</dd>
                <dt>図鑑カテゴリー</dt><dd>{food.dexCategory}</dd>
                {food.source && <><dt>成分表の食品群</dt><dd>{food.source.group} {food.source.groupName}</dd></>}
                <dt>発酵食品</dt><dd>{open.fermented ? `はい${food.fermented ? `（1回分の目安 ${food.fermented.minG}g）` : ''}` : '—'}</dd>
                <dt>初登録</dt><dd>{formatJa(open.firstDate, false)}</dd>
              </dl>
            </div>
            <div className="card">
              <div className="tiny" style={{ fontWeight: 800, marginBottom: 6 }}>可食部100g当たり{food.source ? `（食品番号 ${food.source.code}）` : ''}</div>
              {food.per100g ? (
                <dl className="kv">
                  {NUTRIENT_KEYS.map((k) => {
                    const [v, q] = food.per100g![k]
                    return <FragmentKV key={k} k={NUTRIENT_LABELS[k].label} v={v == null ? '未測定' : `${v}${NUTRIENT_LABELS[k].unit}${QUALITY[q]}`} />
                  })}
                </dl>
              ) : <div className="tiny">{food.note}</div>}
              <div className="tiny" style={{ marginTop: 8 }}>{food.source?.officialName} ／ 出典: {foodDbMeta.source}</div>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function FragmentKV({ k, v }: { k: string; v: string }) {
  return <><dt>{k}</dt><dd>{v}</dd></>
}

import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { lastNDays, monthStart, weekStart, addDays } from '../domain/dates'
import { plantKindsInRange } from '../domain/gut'
import { DISCLAIMER_CORRELATION, STATUS_META, STATUS_ORDER, type StatusId } from '../domain/config'
import { describeR, METRIC_BY_ID, METRICS, pairs, PRESET_PAIRS } from '../domain/analysis'
import { BarChart, LineChart, Scatter, type Point } from './charts'
import { Seg } from './common'

type Range = '7' | '30' | '90'

export function Analysis() {
  const { data, days, today } = useStore()
  const [range, setRange] = useState<Range>('7')
  const [status, setStatus] = useState<StatusId | 'overall'>('overall')
  const [px, setPx] = useState('sleepHours')
  const [py, setPy] = useState('strengthVolume')
  const [lag, setLag] = useState(0)
  const [table, setTable] = useState(false)

  const dates = useMemo(() => lastNDays(today, Number(range)), [today, range])
  const ctx = { data, days }
  const series = (get: (d: string) => number | null): Point[] => dates.map((date) => ({ date, value: get(date) }))
  const gutRec = (d: string) => (days.get(d)?.gut.recorded ? days.get(d)!.gut : null)
  const g = data.settings.goals

  const scoreSeries = series((d) => (status === 'overall' ? days.get(d)?.overall ?? null : days.get(d)?.statuses[status].score ?? null))
  const weekPlants = plantKindsInRange(data.meals, weekStart(today), addDays(weekStart(today), 6)).length
  const monthPlants = plantKindsInRange(data.meals, monthStart(today), today).length
  const fermDays = dates.filter((d) => (gutRec(d)?.fermentedServings ?? 0) > 0).length
  const wgDays = dates.filter((d) => (gutRec(d)?.wholeGrainEqG ?? 0) > 0).length

  const corr = useMemo(() => pairs(lastNDays(today, 90), METRIC_BY_ID[px], METRIC_BY_ID[py], lag, ctx), [px, py, lag, today, data, days]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <h1 className="page">分析</h1>
      <Seg<Range> value={range} onChange={setRange} label="期間" options={[{ value: '7', label: '7日間' }, { value: '30', label: '30日間' }, { value: '90', label: '90日間' }]} />

      <Block title="日別スコア">
        <div className="scroll-x" style={{ marginBottom: 8 }}>
          <div className="chips">
            <button className="chip" aria-pressed={status === 'overall'} onClick={() => setStatus('overall')}>総合（参考）</button>
            {STATUS_ORDER.map((s) => <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{STATUS_META[s].label}</button>)}
          </div>
        </div>
        <BarChart points={scoreSeries} color={status === 'overall' ? 'var(--accent)' : `var(--${status})`} unit="点" label="日別スコア" />
        <p className="tiny">未記録の日は棒を表示しません（0点ではありません）。</p>
      </Block>

      <div className="section-title section"><h2>腸活</h2></div>
      <Block title="食物繊維の摂取量" sub={`目標 ${g.gut.fiberG}g`}>
        <BarChart points={series((d) => gutRec(d)?.fiberG ?? null)} color="var(--gut)" unit="g" goal={g.gut.fiberG} label="食物繊維" />
      </Block>
      <Block title="植物性食品の種類数（日別）" sub={`今週 ${weekPlants}種類 ・ 今月 ${monthPlants}種類`}>
        <BarChart points={series((d) => gutRec(d)?.plantKeys.length ?? null)} color="var(--gut)" unit="種類" goal={g.gut.plantKindsPerDay} label="植物性食品の種類数" />
        <p className="tiny">週・月の数字は期間内のユニークな種類数（同じ植物は1回だけ数えます）。週{g.gut.plantKindsPerWeek}種類はゲーム上の目標です。</p>
      </Block>
      <Block title="発酵食品の摂取頻度" sub={`${fermDays}/${dates.length}日`}>
        <BarChart points={series((d) => gutRec(d)?.fermentedServings ?? null)} color="var(--gut)" unit="回" goal={g.gut.fermentedServings} label="発酵食品の回数" />
      </Block>
      <Block title="全粒穀物の摂取状況" sub={`${wgDays}/${dates.length}日`}>
        <BarChart points={series((d) => gutRec(d)?.wholeGrainEqG ?? null)} color="var(--gut)" unit="g" goal={g.gut.wholeGrainG} label="全粒穀物換算量" />
      </Block>

      <div className="section-title section"><h2>栄養・睡眠・運動</h2></div>
      <Block title="摂取カロリー" sub={`目標 ${g.nutrition.energyKcal}kcal`}>
        <BarChart points={series((d) => gutRec(d)?.nutrients.values.energyKcal ?? null)} color="var(--nutrition)" unit="kcal" goal={g.nutrition.energyKcal} label="摂取カロリー" />
      </Block>
      <Block title="睡眠時間" sub={`目標 ${g.sleep.targetHours}時間`}>
        <LineChart points={series((d) => METRIC_BY_ID.sleepHours.get(d, ctx))} color="var(--sleep)" unit="時間" goal={g.sleep.targetHours} label="睡眠時間" />
        <WeeklySleep />
      </Block>
      <Block title="歩数" sub={`目標 ${g.activity.steps.toLocaleString()}歩`}>
        <BarChart points={series((d) => data.daily[d]?.steps ?? null)} color="var(--activity)" unit="歩" goal={g.activity.steps} label="歩数" />
      </Block>
      <Block title="筋トレ総ボリューム">
        <BarChart points={series((d) => METRIC_BY_ID.strengthVolume.get(d, ctx))} color="var(--strength)" unit="kg" label="筋トレ総ボリューム" />
      </Block>
      <Block title="体重">
        <LineChart points={series((d) => data.daily[d]?.weightKg ?? null)} color="var(--text-2)" unit="kg" label="体重" />
      </Block>

      <div className="section-title section"><h2>横断分析（相関）</h2></div>
      <div className="card stack" data-testid="correlation">
        <div className="note warn">{DISCLAIMER_CORRELATION}</div>
        <div className="chips">
          {PRESET_PAIRS.map((p) => (
            <button key={p.label} className="chip" aria-pressed={px === p.x && py === p.y && lag === p.lag} onClick={() => { setPx(p.x); setPy(p.y); setLag(p.lag) }}>{p.label}</button>
          ))}
        </div>
        <div className="grid2">
          <label className="field"><span>横軸（X）</span><select className="input" value={px} onChange={(e) => setPx(e.target.value)}>{METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
          <label className="field"><span>縦軸（Y）</span><select className="input" value={py} onChange={(e) => setPy(e.target.value)}>{METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        </div>
        <Seg<string> value={String(lag)} onChange={(v) => setLag(Number(v))} label="比較する日" options={[{ value: '0', label: 'Yは同じ日' }, { value: '1', label: 'Yは翌日' }]} />
        <Scatter pts={corr.pts} xLabel={METRIC_BY_ID[px].label} yLabel={(lag ? '翌日の' : '') + METRIC_BY_ID[py].label} xUnit={METRIC_BY_ID[px].unit} yUnit={METRIC_BY_ID[py].unit} color="var(--accent)" />
        <div className="small" data-testid="corr-text">{describeR(corr.r, corr.pts.length)}</div>
        <p className="tiny">直近90日のうち、両方の値がそろった日を使っています。相関が見られても「XがYを変えた」とは言えません。気づきのきっかけとして使い、気になる体調の変化は専門家に相談してください。</p>
        <button className="btn sm ghost" onClick={() => setTable((t) => !t)}>{table ? '表を閉じる' : 'データを表で見る'}</button>
        {table && (
          <table className="small num" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>日付</th><th style={{ textAlign: 'right' }}>X</th><th style={{ textAlign: 'right' }}>Y</th></tr></thead>
            <tbody>{corr.pts.map((p) => <tr key={p.date}><td>{p.date}</td><td style={{ textAlign: 'right' }}>{p.x}</td><td style={{ textAlign: 'right' }}>{p.y}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function WeeklySleep() {
  const { data, today } = useStore()
  const weeks = [3, 2, 1, 0].map((i) => {
    const ws = addDays(weekStart(today), -7 * i)
    const vals = lastNDays(addDays(ws, 6), 7).map((d) => METRIC_BY_ID.sleepHours.get(d, { data, days: new Map() })).filter((v): v is number => v != null)
    return { ws, avg: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null, n: vals.length }
  })
  return (
    <dl className="kv" style={{ marginTop: 10 }}>
      {weeks.map((w) => <Fragment key={w.ws}><dt>{w.ws.slice(5).replace('-', '/')}〜の週 平均</dt><dd>{w.avg == null ? '記録なし' : `${w.avg}時間（${w.n}日）`}</dd></Fragment>)}
    </dl>
  )
}

function Block({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="card section">
      <div className="row between" style={{ marginBottom: 6 }}><b className="small">{title}</b>{sub && <span className="tiny">{sub}</span>}</div>
      {children}
    </div>
  )
}

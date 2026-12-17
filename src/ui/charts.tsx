import { useState } from 'react'
import { formatJa } from '../domain/dates'

export interface Point {
  date: string
  value: number | null
}

const W = 340
const H = 150
const PAD = { l: 30, r: 8, t: 10, b: 20 }

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p
  return 10 * p
}
const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10))

function Axes({ max, min = 0 }: { max: number; min?: number }) {
  const ticks = [min, (min + max) / 2, max]
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min || 1)) * (H - PAD.t - PAD.b)
  return (
    <g className="grid">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />
          <text x={PAD.l - 4} y={y(t) + 3} textAnchor="end">{fmt(t)}</text>
        </g>
      ))}
    </g>
  )
}

function xLabels(points: Point[], x: (i: number) => number) {
  const n = points.length
  const step = Math.max(1, Math.ceil(n / 6))
  return points.map((p, i) =>
    i % step === 0 || i === n - 1 ? (
      <text key={p.date} x={x(i)} y={H - 5} textAnchor="middle">{formatJa(p.date, false)}</text>
    ) : null,
  )
}

/** 1系列の棒グラフ。タップ/ホバーで値を表示。null は「未記録」として棒を描かない */
export function BarChart({ points, color, unit, goal, label }: { points: Point[]; color: string; unit: string; goal?: number; label: string }) {
  const [sel, setSel] = useState<number | null>(null)
  const vals = points.map((p) => p.value ?? 0)
  const max = niceMax(Math.max(...vals, goal ?? 0))
  const n = points.length
  const bw = (W - PAD.l - PAD.r) / n
  const x = (i: number) => PAD.l + bw * i + bw / 2
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b)
  const barW = Math.max(1.5, Math.min(18, bw - 2))
  const s = sel != null ? points[sel] : null
  const recorded = points.filter((p) => p.value != null)
  return (
    <figure style={{ margin: 0 }}>
      <div className="chart-readout" aria-live="polite">
        {s ? <><b>{formatJa(s.date)}</b>　{s.value == null ? '未記録' : <b>{fmt(s.value)} {unit}</b>}</> : <span className="tiny">棒をタップすると値を表示 ・ 記録 {recorded.length}/{n}日</span>}
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setSel(null)}>
        <Axes max={max} />
        {goal != null && goal > 0 && <line className="goal" x1={PAD.l} x2={W - PAD.r} y1={y(goal)} y2={y(goal)} />}
        {points.map((p, i) =>
          p.value != null && p.value > 0 ? (
            <path key={p.date} fill={color} opacity={sel == null || sel === i ? 1 : 0.45}
              d={roundedTop(x(i) - barW / 2, y(p.value), barW, y(0) - y(p.value), Math.min(4, barW / 2))} />
          ) : null,
        )}
        {points.map((p, i) => (
          <rect key={`h${p.date}`} x={PAD.l + bw * i} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent"
            onMouseEnter={() => setSel(i)} onClick={() => setSel(sel === i ? null : i)} />
        ))}
        {xLabels(points, x)}
      </svg>
      {goal != null && <div className="legend"><span>‐‐ 目標 {fmt(goal)}{unit}</span></div>}
    </figure>
  )
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return ''
  r = Math.min(r, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

/** 折れ線（体重・睡眠時間など）。欠測日は線を切る */
export function LineChart({ points, color, unit, label, goal }: { points: Point[]; color: string; unit: string; label: string; goal?: number }) {
  const [sel, setSel] = useState<number | null>(null)
  const vals = points.map((p) => p.value).filter((v): v is number => v != null)
  if (!vals.length) return <div className="empty">この期間の記録はまだありません</div>
  let min = Math.min(...vals, goal ?? Infinity)
  let max = Math.max(...vals, goal ?? -Infinity)
  const pad = (max - min) * 0.15 || Math.max(1, Math.abs(max) * 0.05)
  min = Math.floor((min - pad) * 10) / 10
  max = Math.ceil((max + pad) * 10) / 10
  const n = points.length
  const x = (i: number) => PAD.l + ((W - PAD.l - PAD.r) * (i + 0.5)) / n
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b)
  const segs: string[] = []
  let cur = ''
  points.forEach((p, i) => {
    if (p.value == null) { if (cur) segs.push(cur); cur = ''; return }
    cur += `${cur ? 'L' : 'M'}${x(i)},${y(p.value)}`
  })
  if (cur) segs.push(cur)
  const s = sel != null ? points[sel] : null
  return (
    <figure style={{ margin: 0 }}>
      <div className="chart-readout" aria-live="polite">
        {s ? <><b>{formatJa(s.date)}</b>　{s.value == null ? '未記録' : <b>{fmt(s.value)} {unit}</b>}</> : <span className="tiny">タップすると値を表示</span>}
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setSel(null)}>
        <Axes max={max} min={min} />
        {goal != null && <line className="goal" x1={PAD.l} x2={W - PAD.r} y1={y(goal)} y2={y(goal)} />}
        {segs.map((d, i) => <path key={i} d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {points.map((p, i) => p.value != null && (
          <circle key={p.date} cx={x(i)} cy={y(p.value)} r={sel === i ? 5 : 3} fill={color} stroke="var(--surface)" strokeWidth={2} />
        ))}
        {sel != null && <line x1={x(sel)} x2={x(sel)} y1={PAD.t} y2={H - PAD.b} stroke="var(--text-3)" strokeWidth={1} />}
        {points.map((p, i) => (
          <rect key={`h${p.date}`} x={x(i) - (W - PAD.l - PAD.r) / n / 2} y={PAD.t} width={(W - PAD.l - PAD.r) / n} height={H - PAD.t - PAD.b} fill="transparent"
            onMouseEnter={() => setSel(i)} onClick={() => setSel(sel === i ? null : i)} />
        ))}
        {xLabels(points, x)}
      </svg>
      {goal != null && <div className="legend"><span>‐‐ 目標 {fmt(goal)}{unit}</span></div>}
    </figure>
  )
}

export function Scatter({ pts, xLabel, yLabel, xUnit, yUnit, color }: {
  pts: { date: string; x: number; y: number }[]; xLabel: string; yLabel: string; xUnit: string; yUnit: string; color: string
}) {
  const [sel, setSel] = useState<number | null>(null)
  if (!pts.length) return <div className="empty">両方の値がそろった日がまだありません</div>
  const ext = (vs: number[]) => {
    let lo = Math.min(...vs), hi = Math.max(...vs)
    const p = (hi - lo) * 0.1 || Math.max(1, Math.abs(hi) * 0.05)
    lo -= p; hi += p
    return [lo, hi]
  }
  const [x0, x1] = ext(pts.map((p) => p.x))
  const [y0, y1] = ext(pts.map((p) => p.y))
  const H2 = 200
  const sx = (v: number) => PAD.l + ((v - x0) / (x1 - x0)) * (W - PAD.l - PAD.r)
  const sy = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (H2 - PAD.t - PAD.b - 6)
  const s = sel != null ? pts[sel] : null
  return (
    <figure style={{ margin: 0 }}>
      <div className="chart-readout" aria-live="polite">
        {s ? <><b>{formatJa(s.date)}</b>　{xLabel} <b>{fmt(s.x)}{xUnit}</b> / {yLabel} <b>{fmt(s.y)}{yUnit}</b></> : <span className="tiny">点をタップすると値を表示</span>}
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H2}`} role="img" aria-label={`${xLabel}と${yLabel}の散布図`}>
        <g className="grid">
          {[y0, (y0 + y1) / 2, y1].map((t) => <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} /><text x={PAD.l - 4} y={sy(t) + 3} textAnchor="end">{fmt(t)}</text></g>)}
          {[x0, (x0 + x1) / 2, x1].map((t) => <text key={t} x={sx(t)} y={H2 - 4} textAnchor="middle">{fmt(t)}</text>)}
        </g>
        {pts.map((p, i) => (
          <g key={p.date + i} onClick={() => setSel(sel === i ? null : i)} onMouseEnter={() => setSel(i)}>
            <circle cx={sx(p.x)} cy={sy(p.y)} r={14} fill="transparent" />
            <circle cx={sx(p.x)} cy={sy(p.y)} r={sel === i ? 6 : 4.5} fill={color} fillOpacity={0.75} stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      <div className="row between tiny"><span>縦軸: {yLabel}（{yUnit}）</span><span>横軸: {xLabel}（{xUnit}）</span></div>
    </figure>
  )
}

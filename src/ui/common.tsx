import { useEffect, type ReactNode } from 'react'
import type { AmountStatus } from '../domain/types'

export function Ring({ value, color, size = 52, stroke = 6, label }: { value: number | null; color: string; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = value == null ? 0 : Math.max(0, Math.min(100, value))
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label ?? (value == null ? '未記録' : `${value}点`)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        {value != null && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${(c * v) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </svg>
      <div className={`v num ${value == null ? 'na' : ''}`}>{value == null ? '未記録' : value}</div>
    </div>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {title && (
          <div className="row between" style={{ marginBottom: 12 }}>
            <h3>{title}</h3>
            <button className="btn sm ghost" onClick={onClose}>閉じる</button>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Rating({ value, onChange, labels }: { value: number | null; onChange: (v: number | null) => void; labels?: [string, string] }) {
  return (
    <div>
      <div className="rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} aria-label={`${n}`} onClick={() => onChange(value === n ? null : n)}>{n}</button>
        ))}
      </div>
      {labels && <div className="row between tiny" style={{ marginTop: 4 }}><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  )
}

export function AmountBadge({ status }: { status: AmountStatus }) {
  if (status === 'entered') return <span className="badge ok">入力値</span>
  if (status === 'converted') return <span className="badge est">推定（目安量換算）</span>
  return <span className="badge est">推定（量不明）</span>
}

export function NumField({ label, value, onChange, unit, step = 1, min = 0, placeholder, testId }: {
  label: string; value: number | null | undefined; onChange: (v: number | null) => void; unit?: string; step?: number; min?: number; placeholder?: string; testId?: string
}) {
  return (
    <label className="field">
      <span>{label}{unit ? `（${unit}）` : ''}</span>
      <input className="input num" type="number" inputMode="decimal" step={step} min={min} placeholder={placeholder}
        data-testid={testId}
        value={value ?? ''} onChange={(e) => {
          const v = e.target.value
          if (v === '') return onChange(null)
          const n = Number(v)
          onChange(Number.isFinite(n) ? n : null)
        }} />
    </label>
  )
}

const paths: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  book: <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22.5zM4 4.5v18M9 7h7" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  trash: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />,
  back: <path d="M15 18l-6-6 6-6" />,
}
export function Icon({ name }: { name: keyof typeof paths | string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

/** 微生物モチーフ（抽象的な形状のみ） */
export function Microbes({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 200" aria-hidden="true">
      <g fill="none" strokeWidth="2.2">
        <ellipse cx="120" cy="70" rx="38" ry="18" transform="rotate(-25 120 70)" stroke="var(--gut)" />
        <ellipse cx="120" cy="70" rx="26" ry="9" transform="rotate(-25 120 70)" stroke="var(--gut)" opacity=".5" />
        <circle cx="70" cy="120" r="16" stroke="var(--activity)" opacity=".8" />
        <circle cx="70" cy="120" r="6" fill="var(--activity)" opacity=".35" stroke="none" />
        <circle cx="150" cy="135" r="10" stroke="var(--sleep)" opacity=".8" />
        <path d="M40 60c10-8 22-8 30 0s20 8 30 0" stroke="var(--lifestyle)" opacity=".8" strokeLinecap="round" />
        <circle cx="168" cy="40" r="5" fill="var(--nutrition)" stroke="none" opacity=".7" />
        <circle cx="96" cy="160" r="4" fill="var(--strength)" stroke="none" opacity=".7" />
      </g>
    </svg>
  )
}

export function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--accent)" />
      <ellipse cx="32" cy="32" rx="18" ry="10" transform="rotate(-30 32 32)" fill="none" stroke="var(--accent-ink)" strokeWidth="4" />
      <circle cx="32" cy="32" r="4" fill="var(--accent-ink)" />
    </svg>
  )
}

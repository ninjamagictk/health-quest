import { useState } from 'react'
import { useStore } from '../state/store'
import {
  DISCLAIMER_GUT, DISCLAIMER_SCORE, GUT_STATUS_META, GUT_STATUS_ORDER, STATUS_META, STATUS_ORDER,
  type GutStatusId, type StatusId,
} from '../domain/config'
import { computeDay } from '../domain/engine'
import { formatJa } from '../domain/dates'
import { Icon, Microbes, Ring, Sheet } from './common'

export function useIsDark() {
  const t = document.documentElement.dataset.theme
  if (t === 'dark') return true
  if (t === 'light') return false
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}
export const statusColor = (id: StatusId) => `var(--${id})`

export function Home({ go }: { go: (tab: string, sub?: string) => void }) {
  const { data, today, day, game } = useStore()
  const d = day(today) ?? computeDay(today, data)
  const [open, setOpen] = useState<StatusId | null>(null)
  const [gutOpen, setGutOpen] = useState<GutStatusId | null>(null)
  const lv = game.level

  return (
    <div>
      <section className="card hero" aria-label="レベル">
        <Microbes className="microbes" />
        <div className="tiny" style={{ letterSpacing: '.14em', fontWeight: 800 }}>{formatJa(today)} ・ TODAY</div>
        <div className="row" style={{ marginTop: 8, alignItems: 'flex-end', gap: 16 }}>
          <div className="lv"><span className="muted small">Lv.</span><b className="num" data-testid="level">{lv.level}</b></div>
          <div className="grow">
            <div className="tiny">次のレベルまで {lv.next - lv.current} XP</div>
            <div className="xpbar"><i style={{ width: `${Math.round(lv.progress * 100)}%` }} /></div>
          </div>
        </div>
        <div className="chips-inline">
          <span className="pill" data-testid="today-points">今日 +{d.points} pt</span>
          <span className="pill">累計 {game.totalXp.toLocaleString()} XP</span>
          <span className="pill">🔥 連続 {game.streak.current}日{!game.streak.recordedToday && game.streak.current > 0 ? '（今日まだ）' : ''}</span>
        </div>
      </section>

      <div className="section">
        <div className="section-title">
          <h2>TODAY'S STATUS</h2>
          <span className="sub">総合（参考）{d.overall ?? '—'}</span>
        </div>
        <div className="status-grid">
          {STATUS_ORDER.map((id) => {
            const s = d.statuses[id]
            const meta = STATUS_META[id]
            return (
              <button key={id} className="status-card" onClick={() => setOpen(id)} data-testid={`status-${id}`} aria-label={`${meta.label} ${s.score ?? '未記録'}`}>
                <div className="top">
                  <Ring value={s.score} color={statusColor(id)} />
                  <div className="grow">
                    <div className="en">{meta.en}</div>
                    <div className="name">{meta.label}</div>
                  </div>
                </div>
                <div className="headline">{s.headline}</div>
                <div className="meta"><span>+{s.points} pt</span><span>Lv.{game.statusLevel[id].level}</span></div>
              </button>
            )
          })}
        </div>
        <p className="disclaimer">総合スコアは記録のあるステータスの平均で、目安にすぎません。良し悪しは個別のステータスと根拠で確認してください。未記録の項目は0点として扱いません。</p>
      </div>

      <div className="section">
        <div className="section-title">
          <h2>TODAY'S GUT STATUS</h2>
          <span className="sub">腸活 {d.gut.overall ?? '—'}</span>
        </div>
        <div className="card" data-testid="gut-status">
          {GUT_STATUS_ORDER.map((id) => {
            const s = d.gut.statuses[id]
            return (
              <button key={id} className="gut-row" onClick={() => setGutOpen(id)} data-testid={`gut-${id}`}>
                <div>
                  <div className="label">{GUT_STATUS_META[id].label}</div>
                  <div className="tiny">{s.value}{s.unit} / 目標 {s.goal}{s.unit}</div>
                </div>
                <div className="score num">{s.score ?? '—'}<small>{s.score != null ? ' 点' : ''}</small></div>
                <div className="bar"><i style={{ width: `${s.score ?? 0}%` }} /></div>
                <div className="facts num">
                  <span>今日 +{s.points}pt</span>
                  <span>達成率 {Math.round(s.achievement * 100)}%</span>
                  <span style={{ color: 'var(--accent)' }}>根拠を見る ›</span>
                </div>
              </button>
            )
          })}
        </div>
        <p className="disclaimer">{DISCLAIMER_GUT}</p>
      </div>

      <div className="section">
        <div className="section-title"><h2>WEEKLY CHALLENGE</h2><span className="sub">達成で +{game.weekChallenges[0]?.reward ?? 0} XP</span></div>
        <div className="card">
          {game.weekChallenges.map((c) => (
            <div key={c.id} className="list-row">
              <span className="dot" style={{ background: statusColor(c.status) }} />
              <div className="grow">
                <div className="small" style={{ fontWeight: 700 }}>{c.label} {c.done && <span className="badge ok">達成</span>}</div>
                <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, (c.value / c.target) * 100)}%`, background: statusColor(c.status) }} /></div>
                {c.note && <div className="tiny" style={{ marginTop: 4 }}>{c.note}</div>}
              </div>
              <div className="small num muted">{c.value}/{c.target}{c.unit}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="grid2">
          <button className="btn primary" onClick={() => go('record', 'meal')}>食事を記録</button>
          <button className="btn" onClick={() => go('record', 'sleep')}>睡眠を記録</button>
          <button className="btn" onClick={() => go('record', 'workout')}>運動を記録</button>
          <button className="btn" onClick={() => go('record', 'life')}>生活を記録</button>
        </div>
      </div>

      <div className="section">
        <div className="section-title"><h2>ACHIEVEMENTS</h2><span className="sub">{game.achievements.filter((a) => a.unlockedAt).length}/{game.achievements.length}</span></div>
        <div className="card">
          <div className="chips">
            {game.achievements.map((a) => (
              <span key={a.id} className="pill" title={a.description} style={{ opacity: a.unlockedAt ? 1 : 0.4 }}>{a.unlockedAt ? '🏆' : '🔒'} {a.label}</span>
            ))}
          </div>
        </div>
      </div>
      <p className="disclaimer">{DISCLAIMER_SCORE}</p>

      <Sheet open={open != null} onClose={() => setOpen(null)} title={open ? `${STATUS_META[open].label}の評価` : ''}>
        {open && (() => {
          const s = d.statuses[open]
          return (
            <div className="stack">
              <div className="row">
                <Ring value={s.score} color={statusColor(open)} size={72} stroke={8} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 18 }}>{s.headline}</div>
                  <div className="muted small">今日 +{s.points} pt ・ Lv.{game.statusLevel[open].level}（{game.statusXp[open]} XP）</div>
                </div>
              </div>
              {s.breakdown.length > 0 && (
                <div className="card"><dl className="kv">{s.breakdown.map((b) => <FragmentKV key={b.label} k={b.label} v={b.value} />)}</dl></div>
              )}
              {s.notes.map((n) => <div key={n} className="note warn">{n}</div>)}
              <div className="card"><div className="tiny" style={{ marginBottom: 6, fontWeight: 800 }}>評価の根拠</div><ul className="reasons">{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul></div>
              {open === 'gut' && <button className="btn block" onClick={() => setOpen(null)}>下の TODAY'S GUT STATUS で5項目を確認</button>}
              <p className="tiny">評価基準・目標値は設定画面で変更できます。{DISCLAIMER_SCORE}</p>
            </div>
          )
        })()}
      </Sheet>

      <Sheet open={gutOpen != null} onClose={() => setGutOpen(null)} title={gutOpen ? GUT_STATUS_META[gutOpen].label : ''}>
        {gutOpen && (() => {
          const s = d.gut.statuses[gutOpen]
          return (
            <div className="stack" data-testid="gut-detail">
              <div className="grid3">
                <div className="card"><div className="tiny">スコア</div><div style={{ fontSize: 22, fontWeight: 800 }}>{s.score ?? '—'}</div></div>
                <div className="card"><div className="tiny">今日の獲得</div><div style={{ fontSize: 22, fontWeight: 800 }}>+{s.points}</div></div>
                <div className="card"><div className="tiny">達成率</div><div style={{ fontSize: 22, fontWeight: 800 }}>{Math.round(s.achievement * 100)}%</div></div>
              </div>
              <div className="card">
                <div className="tiny" style={{ marginBottom: 6, fontWeight: 800 }}>評価の根拠</div>
                <ul className="reasons">{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
              <div className="card">
                <div className="tiny" style={{ marginBottom: 6, fontWeight: 800 }}>内訳</div>
                {s.contributions.length === 0 ? <div className="tiny">該当する記録はまだありません</div> : (
                  <dl className="kv">{s.contributions.map((c, i) => <FragmentKV key={i} k={c.name} v={c.text} />)}</dl>
                )}
              </div>
              <div className="tiny">ポイント内訳: 摂取 {s.intakePoints}pt（上限あり）＋ 目標達成ボーナス {s.bonusPoints}pt（50%で+5、100%で+10）。ポイントは食習慣を可視化するアプリ独自の指標で、医学的な数値ではありません。</div>
            </div>
          )
        })()}
      </Sheet>
    </div>
  )
}

function FragmentKV({ k, v }: { k: string; v: string }) {
  return <><dt>{k}</dt><dd>{v}</dd></>
}

export function SettingsButton({ onClick }: { onClick: () => void }) {
  return <button className="icon-btn" aria-label="設定" onClick={onClick}><Icon name="gear" /></button>
}

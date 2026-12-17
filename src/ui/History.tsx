import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { formatJa } from '../domain/dates'
import { MEAL_TYPE_LABEL } from '../domain/parser'
import { formatMinutes, sleepMinutes } from '../domain/health'
import type { Meal, SleepLog, Workout } from '../domain/types'
import { MealEditor } from './MealEditor'
import { SleepForm, WorkoutForm } from './Record'
import { Sheet } from './common'

const MEAL_ORDER = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 }

export function History() {
  const { data, commit, today, day } = useStore()
  const [editMeal, setEditMeal] = useState<Meal | null>(null)
  const [editSleep, setEditSleep] = useState<SleepLog | null>(null)
  const [editWorkout, setEditWorkout] = useState<Workout | null>(null)
  const [limit, setLimit] = useState(14)

  const dates = useMemo(() => {
    const s = new Set<string>([
      ...data.meals.map((m) => m.date), ...data.sleep.map((x) => x.date), ...data.workouts.map((w) => w.date),
      ...Object.entries(data.daily).filter(([, l]) => Object.keys(l).length > 1).map(([d]) => d),
    ])
    return [...s].sort().reverse()
  }, [data])

  if (!dates.length) return <div><h1 className="page">履歴</h1><div className="card empty">まだ記録がありません。<br />「記録」タブから食事・睡眠・運動を記録しましょう。</div></div>

  return (
    <div>
      <h1 className="page">履歴</h1>
      {dates.slice(0, limit).map((d) => {
        const meals = data.meals.filter((m) => m.date === d).sort((a, b) => MEAL_ORDER[a.mealType] - MEAL_ORDER[b.mealType])
        const sleeps = data.sleep.filter((s) => s.date === d)
        const works = data.workouts.filter((w) => w.date === d)
        const log = data.daily[d]
        const r = day(d)
        return (
          <section key={d} className="section" data-testid={`day-${d}`}>
            <div className="section-title">
              <h2>{formatJa(d)}{d === today ? ' ・ 今日' : ''}</h2>
              <span className="sub">{r ? `+${r.points}pt ・ 総合(参考) ${r.overall ?? '—'}` : ''}</span>
            </div>
            <div className="card">
              {meals.map((m) => (
                <button key={m.id} className="list-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', borderTop: '1px solid var(--line)' }} onClick={() => setEditMeal(m)} data-testid="history-meal">
                  <span className="pill">{MEAL_TYPE_LABEL[m.mealType]}</span>
                  <span className="grow small">{m.items.map((i) => i.name).join('、') || '（品目なし）'}</span>
                  <span className="tiny">編集 ›</span>
                </button>
              ))}
              {sleeps.map((s) => (
                <button key={s.id} className="list-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', borderTop: '1px solid var(--line)' }} onClick={() => setEditSleep(s)}>
                  <span className="pill">睡眠</span>
                  <span className="grow small num">{s.bedTime.slice(11)} → {s.wakeTime.slice(11)}（{formatMinutes(sleepMinutes(s))}）{s.quality ? ` 評価${s.quality}` : ''}</span>
                  <span className="tiny">編集 ›</span>
                </button>
              ))}
              {works.map((w) => (
                <button key={w.id} className="list-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', borderTop: '1px solid var(--line)' }} onClick={() => setEditWorkout(w)}>
                  <span className="pill">運動</span>
                  <span className="grow small">
                    {[...w.strength.map((s) => `${s.exercise} ${s.weightKg != null ? `${s.weightKg}kg×` : ''}${s.reps}回×${s.sets}`), ...w.cardio.map((c) => `${c.kind} ${c.minutes}分`)].join('、')}
                  </span>
                  <span className="tiny">編集 ›</span>
                </button>
              ))}
              {log && (
                <div className="list-row small" style={{ borderTop: '1px solid var(--line)' }}>
                  <span className="pill">生活</span>
                  <span className="grow muted">
                    {[log.restDay && '休息日', log.steps != null && `${log.steps.toLocaleString()}歩`, log.waterMl != null && `水分${log.waterMl}ml`,
                      log.weightKg != null && `${log.weightKg}kg`, log.bowel != null && `お通じ${log.bowel}`,
                      log.habits && `習慣${Object.values(log.habits).filter(Boolean).length}件`].filter(Boolean).join('・') || '—'}
                  </span>
                </div>
              )}
            </div>
          </section>
        )
      })}
      {dates.length > limit && <button className="btn block section" onClick={() => setLimit((l) => l + 14)}>さらに表示</button>}

      <Sheet open={editMeal != null} onClose={() => setEditMeal(null)} title="食事を編集">
        {editMeal && (
          <MealEditor key={editMeal.id} initial={editMeal} today={today}
            onSave={(m) => { commit((d) => ({ ...d, meals: d.meals.map((x) => (x.id === m.id ? m : x)) }), '変更を保存しました'); setEditMeal(null) }}
            onDelete={() => { if (confirm('この食事を削除しますか？')) { commit((d) => ({ ...d, meals: d.meals.filter((x) => x.id !== editMeal.id) }), '削除しました'); setEditMeal(null) } }} />
        )}
      </Sheet>
      <Sheet open={editSleep != null} onClose={() => setEditSleep(null)} title="睡眠を編集">
        {editSleep && (
          <div className="stack">
            <SleepForm key={editSleep.id} initial={editSleep} onDone={() => setEditSleep(null)} />
            <button className="btn danger block" onClick={() => { commit((d) => ({ ...d, sleep: d.sleep.filter((x) => x.id !== editSleep.id) }), '削除しました'); setEditSleep(null) }}>この記録を削除</button>
          </div>
        )}
      </Sheet>
      <Sheet open={editWorkout != null} onClose={() => setEditWorkout(null)} title="運動を編集">
        {editWorkout && (
          <div className="stack">
            <WorkoutForm key={editWorkout.id} initial={editWorkout} onDone={() => setEditWorkout(null)} />
            <button className="btn danger block" onClick={() => { commit((d) => ({ ...d, workouts: d.workouts.filter((x) => x.id !== editWorkout.id) }), '削除しました'); setEditWorkout(null) }}>この記録を削除</button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

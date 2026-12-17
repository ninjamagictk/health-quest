import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { MealEditor } from './MealEditor'
import { NumField, Rating, Seg } from './common'
import { addDays, formatJa } from '../domain/dates'
import { formatMinutes, sleepMinutes } from '../domain/health'
import { uid } from '../domain/id'
import { GOAL_REFERENCES } from '../domain/config'
import type { CardioEntry, DailyLog, SleepLog, StrengthSet, Workout } from '../domain/types'

export type RecordTab = 'meal' | 'sleep' | 'workout' | 'life'

export function Record({ sub, setSub }: { sub: RecordTab; setSub: (s: RecordTab) => void }) {
  const { today, commit } = useStore()
  return (
    <div>
      <h1 className="page">記録</h1>
      <Seg<RecordTab> value={sub} onChange={setSub} label="記録の種類" options={[
        { value: 'meal', label: '食事' }, { value: 'sleep', label: '睡眠' }, { value: 'workout', label: '運動' }, { value: 'life', label: '生活' },
      ]} />
      <div className="section">
        {sub === 'meal' && (
          <MealEditor today={today}
            onSave={(m) => commit((d) => ({ ...d, meals: [...d.meals, m] }), `${m.items.length}品目を記録しました`)}
            onSaveMany={(ms) => commit((d) => ({ ...d, meals: [...d.meals, ...ms] }), `${ms.length}件の食事を記録しました`)} />
        )}
        {sub === 'sleep' && <SleepForm />}
        {sub === 'workout' && <WorkoutForm />}
        {sub === 'life' && <LifeForm />}
      </div>
    </div>
  )
}

// ───────── 睡眠 ─────────
export function SleepForm({ initial, onDone }: { initial?: SleepLog; onDone?: () => void }) {
  const { today, commit, data } = useStore()
  const [date, setDate] = useState(initial?.date ?? today)
  const [bed, setBed] = useState(initial?.bedTime.slice(11) ?? '23:00')
  const [wake, setWake] = useState(initial?.wakeTime.slice(11) ?? '06:30')
  const [quality, setQuality] = useState<number | null>(initial?.quality ?? null)
  // 就寝時刻が起床時刻より遅ければ前日の就寝とみなす
  const bedDate = bed > wake ? addDays(date, -1) : date
  const log: SleepLog = {
    id: initial?.id ?? uid(), date, bedTime: `${bedDate}T${bed}`, wakeTime: `${date}T${wake}`,
    quality: quality as SleepLog['quality'], createdAt: initial?.createdAt ?? new Date().toISOString(),
  }
  const min = sleepMinutes(log)
  const valid = min > 0 && min <= 20 * 60
  const save = () => {
    commit((d) => ({ ...d, sleep: [...d.sleep.filter((s) => s.id !== log.id), log] }), '睡眠を記録しました')
    onDone?.()
  }
  const recent = [...data.sleep].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  return (
    <div className="stack">
      <label className="field"><span>起床した日</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <div className="grid2">
        <label className="field"><span>就寝時刻</span><input className="input" type="time" value={bed} onChange={(e) => setBed(e.target.value)} data-testid="bed" /></label>
        <label className="field"><span>起床時刻</span><input className="input" type="time" value={wake} onChange={(e) => setWake(e.target.value)} data-testid="wake" /></label>
      </div>
      <div className="card row between">
        <span className="muted small">睡眠時間（{formatJa(bedDate, false)} {bed} → {formatJa(date, false)} {wake}）</span>
        <b className="num" data-testid="sleep-duration">{valid ? formatMinutes(min) : '—'}</b>
      </div>
      {!valid && <div className="note warn">睡眠時間が0分以下または20時間を超えています。時刻を確認してください。</div>}
      <div className="field"><span>睡眠の自己評価（任意）</span><Rating value={quality} onChange={setQuality} labels={['よく眠れなかった', 'よく眠れた']} /></div>
      <button className="btn primary block" disabled={!valid} onClick={save} data-testid="save-sleep">{initial ? '変更を保存' : '記録する'}</button>
      <p className="tiny">{GOAL_REFERENCES.sleep}</p>
      {!initial && recent.length > 0 && (
        <div className="card">
          <div className="tiny" style={{ fontWeight: 800, marginBottom: 4 }}>最近の記録</div>
          {recent.map((s) => <div key={s.id} className="list-row small"><span className="grow">{formatJa(s.date)}</span><span className="num">{formatMinutes(sleepMinutes(s))}</span><span className="muted">{s.quality ? `評価${s.quality}` : ''}</span></div>)}
        </div>
      )}
    </div>
  )
}

// ───────── 運動 ─────────
const EXERCISES = ['スクワット', 'ベンチプレス', 'デッドリフト', '腕立て伏せ', '懸垂', 'ショルダープレス', 'ラットプルダウン', 'ランジ', 'プランク', 'レッグプレス']
const CARDIO = ['ウォーキング', 'ジョギング', 'ランニング', 'サイクリング', '水泳', 'エアロバイク', 'ダンス', 'その他']

export function WorkoutForm({ initial, onDone }: { initial?: Workout; onDone?: () => void }) {
  const { today, commit, data } = useStore()
  const [date, setDate] = useState(initial?.date ?? today)
  const [strength, setStrength] = useState<StrengthSet[]>(initial?.strength ?? [])
  const [cardio, setCardio] = useState<CardioEntry[]>(initial?.cardio ?? [])
  const rest = Boolean(data.daily[date]?.restDay)
  const valid = strength.every((s) => s.exercise.trim() && s.reps > 0 && s.sets > 0) && cardio.every((c) => c.minutes > 0) && (strength.length + cardio.length > 0)
  const save = () => {
    const w: Workout = { id: initial?.id ?? uid(), date, strength, cardio, createdAt: initial?.createdAt ?? new Date().toISOString() }
    commit((d) => {
      const daily = { ...d.daily }
      // 筋トレを記録した日は休息日の記録を外す
      if (strength.length && daily[date]?.restDay) daily[date] = { ...daily[date], restDay: false }
      return { ...d, daily, workouts: [...d.workouts.filter((x) => x.id !== w.id), w] }
    }, '運動を記録しました')
    if (!initial) { setStrength([]); setCardio([]) }
    onDone?.()
  }
  const toggleRest = () => commit((d) => ({ ...d, daily: { ...d.daily, [date]: { ...(d.daily[date] ?? { date }), date, restDay: !rest } } }), rest ? '休息日を解除しました' : '休息日として記録しました')
  const upS = (i: number, p: Partial<StrengthSet>) => setStrength((c) => c.map((s, j) => (j === i ? { ...s, ...p } : s)))
  const upC = (i: number, p: Partial<CardioEntry>) => setCardio((c) => c.map((s, j) => (j === i ? { ...s, ...p } : s)))
  return (
    <div className="stack">
      <label className="field"><span>日付</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      {!initial && (
        <div className="card row between">
          <div><div style={{ fontWeight: 800 }}>休息日</div><div className="tiny">休むことも評価します。筋トレをしない日に記録できます。</div></div>
          <button className={`btn sm ${rest ? 'primary' : ''}`} onClick={toggleRest} data-testid="rest-day">{rest ? '休息日 ✓' : '休息日にする'}</button>
        </div>
      )}
      <div className="section-title"><h2>筋トレ</h2></div>
      <datalist id="ex-list">{EXERCISES.map((e) => <option key={e} value={e} />)}</datalist>
      {strength.map((s, i) => (
        <div key={i} className="item">
          <div className="row"><input className="input grow" list="ex-list" placeholder="種目" value={s.exercise} onChange={(e) => upS(i, { exercise: e.target.value })} data-testid="ex-name" />
            <button className="btn sm ghost" onClick={() => setStrength((c) => c.filter((_, j) => j !== i))}>削除</button></div>
          <div className="grid3" style={{ marginTop: 8 }}>
            <NumField label="重量" unit="kg" step={0.5} value={s.weightKg} onChange={(v) => upS(i, { weightKg: v })} placeholder="自重" testId="ex-weight" />
            <NumField label="回数" value={s.reps} onChange={(v) => upS(i, { reps: v ?? 0 })} testId="ex-reps" />
            <NumField label="セット" value={s.sets} onChange={(v) => upS(i, { sets: v ?? 0 })} testId="ex-sets" />
          </div>
        </div>
      ))}
      <button className="btn ghost block" onClick={() => setStrength((c) => [...c, { exercise: '', weightKg: null, reps: 10, sets: 3 }])} data-testid="add-strength">＋ 種目を追加</button>
      <div className="section-title"><h2>有酸素運動</h2></div>
      {cardio.map((c, i) => (
        <div key={i} className="item">
          <div className="row">
            <select className="input grow" value={c.kind} onChange={(e) => upC(i, { kind: e.target.value })}>{CARDIO.map((k) => <option key={k}>{k}</option>)}</select>
            <button className="btn sm ghost" onClick={() => setCardio((x) => x.filter((_, j) => j !== i))}>削除</button>
          </div>
          <div className="grid2" style={{ marginTop: 8 }}>
            <NumField label="時間" unit="分" value={c.minutes} onChange={(v) => upC(i, { minutes: v ?? 0 })} testId="cardio-min" />
            <label className="field"><span>強度</span>
              <select className="input" value={c.intensity} onChange={(e) => upC(i, { intensity: e.target.value as CardioEntry['intensity'] })}>
                <option value="light">軽い</option><option value="moderate">ややきつい</option><option value="vigorous">きつい</option>
              </select></label>
          </div>
        </div>
      ))}
      <button className="btn ghost block" onClick={() => setCardio((c) => [...c, { kind: 'ウォーキング', minutes: 30, intensity: 'moderate' }])} data-testid="add-cardio">＋ 有酸素運動を追加</button>
      <button className="btn primary block" disabled={!valid} onClick={save} data-testid="save-workout">{initial ? '変更を保存' : '記録する'}</button>
      <p className="tiny">{GOAL_REFERENCES.strength} 重量・回数の多さはポイントに影響しません。痛みや強い疲労があるときは休みましょう。</p>
    </div>
  )
}

// ───────── 生活 ─────────
export function LifeForm() {
  const { today, commit, data } = useStore()
  const [date, setDate] = useState(today)
  const [log, setLog] = useState<DailyLog>(data.daily[date] ?? { date })
  useEffect(() => {
    setLog(data.daily[date] ?? { date })
  }, [date]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<DailyLog>) => setLog((l) => ({ ...l, ...p }))
  const habits = data.settings.habits.filter((h) => h.active)
  const save = () => commit((d) => ({ ...d, daily: { ...d.daily, [date]: { ...log, date } } }), '生活ログを保存しました')
  return (
    <div className="stack">
      <label className="field"><span>日付</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <div className="grid2">
        <NumField label="歩数" unit="歩" step={100} value={log.steps} onChange={(v) => set({ steps: v })} testId="steps" />
        <NumField label="体重" unit="kg" step={0.1} value={log.weightKg} onChange={(v) => set({ weightKg: v })} testId="weight" />
      </div>
      <div>
        <NumField label="水分（飲み水）" unit="ml" step={50} value={log.waterMl} onChange={(v) => set({ waterMl: v })} testId="water" />
        <div className="chips" style={{ marginTop: 8 }}>
          {[150, 200, 350, 500].map((n) => <button key={n} className="chip" onClick={() => set({ waterMl: (log.waterMl ?? 0) + n })}>＋{n}ml</button>)}
        </div>
      </div>
      <NumField label="日常活動（家事・通勤など）" unit="分" step={5} value={log.dailyActivityMin} onChange={(v) => set({ dailyActivityMin: v })} />
      <div className="field"><span>お通じの自己評価（任意）</span><Rating value={log.bowel ?? null} onChange={(v) => set({ bowel: v as DailyLog['bowel'] })} labels={['すっきりしない', 'すっきり']} /></div>
      <div className="card">
        <div className="tiny" style={{ fontWeight: 800 }}>習慣チェック（設定で編集できます）</div>
        {habits.map((h) => (
          <label key={h.id} className="check">
            <input type="checkbox" checked={Boolean(log.habits?.[h.id])} onChange={(e) => set({ habits: { ...(log.habits ?? {}), [h.id]: e.target.checked } })} />
            {h.label}
          </label>
        ))}
      </div>
      <button className="btn primary block" onClick={save} data-testid="save-life">保存する</button>
      <p className="tiny">{GOAL_REFERENCES.steps} {GOAL_REFERENCES.water} 入力しなかった項目は「未記録」となり、減点されません。</p>
    </div>
  )
}

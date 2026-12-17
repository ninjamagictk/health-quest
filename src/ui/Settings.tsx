import { useRef, useState, type ReactNode } from 'react'
import { useStore } from '../state/store'
import { DEFAULT_GOALS, DISCLAIMER_GUT, DISCLAIMER_SCORE, GOAL_REFERENCES, NUTRITION_PRESETS, POINTS, type AllGoals } from '../domain/config'
import { exportJson, importJson } from '../storage/repository'
import { emptyData } from '../storage/schema'
import { foodDbMeta, foods } from '../domain/foodDb'
import { uid } from '../domain/id'
import { NumField, Seg } from './common'

type Path<K extends keyof AllGoals> = keyof AllGoals[K]

export function Settings({ onBack }: { onBack: () => void }) {
  const { data, commit, replaceAll } = useStore()
  const g = data.settings.goals
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [newHabit, setNewHabit] = useState('')

  const setGoal = <K extends keyof AllGoals>(k: K, f: Path<K>, v: number | null) => {
    if (v == null || v < 0) return
    commit((d) => ({ ...d, settings: { ...d.settings, goals: { ...d.settings.goals, [k]: { ...d.settings.goals[k], [f]: v } } } }))
  }
  const G = <K extends keyof AllGoals>(k: K, f: Path<K>, label: string, unit?: string, step = 1, ref?: string) => (
    <div>
      <NumField label={label} unit={unit} step={step} min={0} value={g[k][f] as number} onChange={(v) => setGoal(k, f, v && v > 0 ? v : null)} testId={`goal-${String(k)}-${String(f)}`} />
      {ref && <div className="tiny" style={{ marginTop: 4 }}>{ref}</div>}
    </div>
  )

  const doExport = () => {
    const blob = new Blob([exportJson(data)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `health-quest-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMsg('エクスポートしました')
  }
  const doImport = async (file: File) => {
    try {
      const d = importJson(await file.text())
      if (!confirm(`食事${d.meals.length}件・睡眠${d.sleep.length}件・運動${d.workouts.length}件を読み込みます。現在のデータは置き換えられます。よろしいですか？`)) return
      replaceAll(d)
      setMsg('インポートしました')
    } catch (e) {
      setMsg(`読み込めませんでした: ${(e as Error).message}`)
    }
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="btn sm ghost" onClick={onBack}>‹ 戻る</button>
        <h1 className="page grow" style={{ margin: 0 }}>設定</h1>
      </div>
      <p className="tiny">{DISCLAIMER_SCORE} 目標値は個人差が大きいため、ご自身に合わせて調整してください。持病のある方や治療中の方は医師・管理栄養士の指示を優先してください。</p>

      <Group title="表示">
        <Seg value={data.settings.theme} onChange={(v) => commit((d) => ({ ...d, settings: { ...d.settings, theme: v } }))} label="テーマ"
          options={[{ value: 'system', label: '端末に合わせる' }, { value: 'light', label: 'ライト' }, { value: 'dark', label: 'ダーク' }]} />
      </Group>

      <Group title="腸活の目標">
        <div className="grid2">
          {G('gut', 'fiberG', '食物繊維', 'g/日', 1)}
          {G('gut', 'plantKindsPerDay', '植物性食品', '種類/日')}
          {G('gut', 'plantKindsPerWeek', '植物性食品', '種類/週')}
          {G('gut', 'fermentedServings', '発酵食品', '回/日')}
          {G('gut', 'wholeGrainG', '全粒穀物換算', 'g/日', 10)}
        </div>
        <ul className="reasons tiny">
          <li>{GOAL_REFERENCES.fiberG}</li><li>{GOAL_REFERENCES.plantKindsPerWeek}</li><li>{GOAL_REFERENCES.fermentedServings}</li><li>{GOAL_REFERENCES.wholeGrainG}</li>
        </ul>
        <div className="tiny" style={{ fontWeight: 800, marginTop: 8 }}>食生活バランスの1日の目安（g）</div>
        <div className="grid3">
          {G('balanceTargets', 'staple', '主食', 'g', 10)}
          {G('balanceTargets', 'main', '主菜', 'g', 10)}
          {G('balanceTargets', 'side', '副菜', 'g', 10)}
          {G('balanceTargets', 'dairy', '乳製品', 'g', 10)}
          {G('balanceTargets', 'fruit', '果物', 'g', 10)}
        </div>
        <div className="tiny">{GOAL_REFERENCES.balance}</div>
      </Group>

      <Group title="栄養の目標">
        <div className="chips">
          {Object.entries(NUTRITION_PRESETS).map(([k, p]) => (
            <button key={k} className="chip" onClick={() => commit((d) => ({ ...d, settings: { ...d.settings, goals: {
              ...d.settings.goals,
              gut: { ...d.settings.goals.gut, fiberG: p.fiberG },
              nutrition: { ...d.settings.goals.nutrition, proteinG: p.proteinG, energyKcal: p.energyKcal, saltMaxG: p.saltMaxG },
            } } }), 'プリセットを適用しました')}>{p.label}</button>
          ))}
        </div>
        <div className="tiny">プリセットは日本人の食事摂取基準（2020年版）の値です。年齢・体格・活動量で異なるため参考にとどめてください。</div>
        <div className="grid2">
          {G('nutrition', 'energyKcal', 'エネルギー', 'kcal', 50)}
          {G('nutrition', 'proteinG', 'たんぱく質', 'g', 1)}
          {G('nutrition', 'fatPctMin', '脂質 下限', '%E')}
          {G('nutrition', 'fatPctMax', '脂質 上限', '%E')}
          {G('nutrition', 'carbPctMin', '炭水化物 下限', '%E')}
          {G('nutrition', 'carbPctMax', '炭水化物 上限', '%E')}
          {G('nutrition', 'saltMaxG', '食塩相当量 上限', 'g', 0.5)}
        </div>
        <ul className="reasons tiny"><li>{GOAL_REFERENCES.energyKcal}</li><li>{GOAL_REFERENCES.proteinG}</li><li>{GOAL_REFERENCES.pfc}</li><li>{GOAL_REFERENCES.saltMaxG}</li></ul>
      </Group>

      <Group title="睡眠の目標">
        <div className="grid2">
          {G('sleep', 'targetHours', '目標睡眠時間', '時間', 0.5)}
          {G('sleep', 'minHours', '最低ライン', '時間', 0.5)}
        </div>
        <label className="field"><span>自己評価の重み（{Math.round(g.sleep.qualityWeight * 100)}%）</span>
          <input type="range" min={0} max={0.8} step={0.1} value={g.sleep.qualityWeight} onChange={(e) => setGoal('sleep', 'qualityWeight', Number(e.target.value))} />
        </label>
        <div className="tiny">{GOAL_REFERENCES.sleep}</div>
      </Group>

      <Group title="運動の目標">
        <div className="grid2">
          {G('strength', 'sessionsPerWeek', '筋トレ', '回/週')}
          {G('activity', 'steps', '歩数', '歩/日', 500)}
          {G('activity', 'cardioMinPerWeek', '有酸素運動', '分/週', 10)}
        </div>
        <ul className="reasons tiny"><li>{GOAL_REFERENCES.strength}</li><li>{GOAL_REFERENCES.steps}</li><li>{GOAL_REFERENCES.cardio}</li>
          <li>筋トレのポイントは直近7日で「目標回数＋1回」まで。歩数・有酸素運動も目標で頭打ちです（過度な運動を促さないため）。</li></ul>
      </Group>

      <Group title="生活習慣">
        {G('lifestyle', 'waterMl', '水分（飲み水）', 'ml/日', 100, GOAL_REFERENCES.water)}
        <div className="tiny" style={{ fontWeight: 800 }}>習慣チェックの項目</div>
        {data.settings.habits.map((h) => (
          <label key={h.id} className="check">
            <input type="checkbox" checked={h.active} onChange={(e) => commit((d) => ({ ...d, settings: { ...d.settings, habits: d.settings.habits.map((x) => (x.id === h.id ? { ...x, active: e.target.checked } : x)) } }))} />
            <span className="grow">{h.label}</span>
            <button className="btn sm ghost" onClick={() => commit((d) => ({ ...d, settings: { ...d.settings, habits: d.settings.habits.filter((x) => x.id !== h.id) } }))}>削除</button>
          </label>
        ))}
        <div className="row">
          <input className="input grow" placeholder="新しい習慣（例: 夜9時以降は間食しない）" value={newHabit} onChange={(e) => setNewHabit(e.target.value)} />
          <button className="btn" disabled={!newHabit.trim()} onClick={() => { commit((d) => ({ ...d, settings: { ...d.settings, habits: [...d.settings.habits, { id: uid(), label: newHabit.trim(), active: true }] } })); setNewHabit('') }}>追加</button>
        </div>
      </Group>

      <Group title="ポイント設計（参考）">
        <ul className="reasons tiny">
          <li>腸活: 食物繊維 {POINTS.gut.fiberPerGram}pt/g、豆類 +{POINTS.gut.legumeItem}、新しい植物の種類 +{POINTS.gut.plantKindNew}、発酵食品1回 +{POINTS.gut.fermentedServing}、全粒穀物 10gごと+{POINTS.gut.wholeGrainPer10g}。各項目に上限あり。目標の50%で+{POINTS.gut.goalHalfBonus}、100%で+{POINTS.gut.goalFullBonus}</li>
          <li>栄養: 目標範囲内の項目ごとに +{POINTS.nutrition.perComponentInRange}（上限 {POINTS.nutrition.capPerDay}）</li>
          <li>睡眠: 記録 +{POINTS.sleep.record}、目標時間達成 +{POINTS.sleep.durationGoal}、自己評価4以上 +{POINTS.sleep.qualityGood}</li>
          <li>筋トレ: 1回 +{POINTS.strength.session}（直近7日で目標+1回まで）、休息日 +{POINTS.strength.restDay}</li>
          <li>活動量: 歩数目標50% +{POINTS.activity.stepsHalf}／100% +{POINTS.activity.stepsFull}、有酸素10分ごと +{POINTS.activity.cardioPer10Min}（1日{POINTS.activity.cardioCapPerDay}まで）</li>
          <li>生活習慣: 水分の記録 +{POINTS.lifestyle.waterRecord}・目標達成 +{POINTS.lifestyle.waterGoal}、習慣1つ +{POINTS.lifestyle.perHabit}</li>
          <li>マイナスポイントはありません。記録できなかった日は「未記録」として扱い、0点にしません。</li>
        </ul>
        <button className="btn sm ghost" onClick={() => confirm('すべての目標値を初期値に戻しますか？') && commit((d) => ({ ...d, settings: { ...d.settings, goals: structuredClone(DEFAULT_GOALS) } }), '初期値に戻しました')}>目標値を初期値に戻す</button>
      </Group>

      <Group title="データ管理">
        <div className="tiny">データはこの端末のブラウザ内（localStorage）だけに保存され、外部には送信されません。Safariの「履歴とWebサイトデータを消去」で消えるため、定期的にエクスポートしてください。</div>
        <div className="grid2">
          <button className="btn" onClick={doExport} data-testid="export">JSONエクスポート</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>JSONインポート</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden data-testid="import-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = '' }} />
        {msg && <div className="note">{msg}</div>}
        <button className="btn danger block" onClick={() => { if (confirm('すべての記録を削除します。元に戻せません。よろしいですか？')) { replaceAll(emptyData()); setMsg('データを初期化しました') } }}>すべてのデータを削除</button>
      </Group>

      <Group title="このアプリについて">
        <ul className="reasons tiny">
          <li>栄養データ: {foodDbMeta.source}（{foods.length}食品を収録）。{foodDbMeta.sourceNote} {foodDbMeta.csvCredit}</li>
          <li>「推定」表示: 量を目安から換算した場合、成分表で推定値（括弧付き）の成分を含む場合、複合料理を配合比で近似した場合。</li>
          <li>{DISCLAIMER_GUT}</li>
          <li>このアプリは医療機器ではなく、診断・治療を目的としたものではありません。</li>
        </ul>
      </Group>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-title"><h2>{title}</h2></div>
      <div className="card stack">{children}</div>
    </section>
  )
}

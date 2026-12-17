import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { computeAllDays, computeGame, type DayResult, type GameState } from '../domain/engine'
import { dateKey } from '../domain/dates'
import { getFood } from '../domain/foodDb'
import { loadData, saveData, type StorageAdapter } from '../storage/repository'
import type { AppData } from '../storage/schema'
import { STATUS_ORDER } from '../domain/config'

interface Derived {
  days: Map<string, DayResult>
  game: GameState
}

interface Store extends Derived {
  data: AppData
  today: string
  commit: (fn: (d: AppData) => AppData, toast?: string) => void
  replaceAll: (d: AppData) => void
  toast: string | null
  warning: string | null
  dismissWarning: () => void
  day: (date: string) => DayResult | undefined
}

const Ctx = createContext<Store | null>(null)

function derive(data: AppData, today: string): Derived {
  const days = computeAllDays(data, today)
  return { days, game: computeGame(data, days, today) }
}

/** 図鑑への新規登録・実績解除・日別スコアのキャッシュを保存データに反映 */
function reconcile(data: AppData, derived: Derived, today: string): AppData {
  let changed = false
  const dex = { ...data.dex }
  for (const m of data.meals) {
    for (const it of m.items) {
      const f = getFood(it.foodId)
      if (f && !dex[f.id]) {
        dex[f.id] = { firstSeen: m.date, seen: false }
        changed = true
      }
    }
  }
  const achievements = { ...data.achievements }
  for (const id of derived.game.newlyUnlocked) {
    achievements[id] = today
    changed = true
  }
  const dailySummaries: AppData['dailySummaries'] = {}
  for (const [d, r] of derived.days) {
    if (!r.recorded) continue
    dailySummaries[d] = {
      overall: r.overall,
      points: r.points,
      scores: Object.fromEntries([...STATUS_ORDER.map((s) => [s, r.statuses[s].score]), ...Object.entries(r.gut.statuses).map(([k, v]) => [`gut.${k}`, v.score])]),
    }
  }
  if (JSON.stringify(dailySummaries) !== JSON.stringify(data.dailySummaries)) changed = true
  return changed ? { ...data, dex, achievements, dailySummaries } : data
}

export function StoreProvider({ storage, children, now = () => new Date() }: { storage: StorageAdapter; children: ReactNode; now?: () => Date }) {
  const initial = useMemo(() => loadData(storage), [storage])
  const [data, setData] = useState<AppData>(initial.data)
  const [warning, setWarning] = useState<string | null>(initial.warning ?? null)
  const [today, setToday] = useState(() => dateKey(now()))
  const [toast, setToast] = useState<string | null>(null)

  // 日付の切り替わりを検知（アプリを開いたまま日付が変わった場合・バックグラウンド復帰時）
  useEffect(() => {
    const check = () => setToday((t) => {
      const k = dateKey(now())
      return k !== t ? k : t
    })
    const id = window.setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [now])

  const derived = useMemo(() => derive(data, today), [data, today])

  // 派生情報（図鑑・実績・日別キャッシュ）を保存データへ反映して永続化
  useEffect(() => {
    const next = reconcile(data, derived, today)
    if (next !== data) setData(next)
    else saveData(storage, data)
    return undefined
  }, [data, derived, today, storage])

  // 通知は順番に表示する（保存完了と実績解除が同時に起きても上書きしない）
  const queue = useRef<string[]>([])
  const showing = useRef(false)
  const pump = useCallback(() => {
    const msg = queue.current.shift()
    showing.current = msg != null
    setToast(msg ?? null)
    if (msg != null) window.setTimeout(pump, 2200)
  }, [])
  const showToast = useCallback((msg: string) => {
    queue.current.push(msg)
    if (!showing.current) pump()
  }, [pump])

  // 記録操作は即座に保存する（保存直後にアプリを閉じても失われないように）
  const dataRef = useRef(data)
  dataRef.current = data
  const commit = useCallback((fn: (d: AppData) => AppData, msg?: string) => {
    const next = fn(dataRef.current)
    dataRef.current = next
    saveData(storage, next)
    setData(next)
    if (msg) showToast(msg)
  }, [showToast, storage])

  const replaceAll = useCallback((d: AppData) => {
    dataRef.current = d
    saveData(storage, d)
    setData(d)
  }, [storage])

  useEffect(() => {
    if (derived.game.newlyUnlocked.length) {
      const a = derived.game.achievements.find((x) => x.id === derived.game.newlyUnlocked[0])
      if (a) showToast(`🏆 実績解除: ${a.label}`)
    }
  }, [derived.game.newlyUnlocked, derived.game.achievements, showToast])

  const value: Store = {
    data,
    today,
    ...derived,
    commit,
    replaceAll,
    toast,
    warning,
    dismissWarning: () => setWarning(null),
    day: (d) => derived.days.get(d),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}

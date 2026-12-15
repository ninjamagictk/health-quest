/** 日付はすべて端末ローカル時刻の "YYYY-MM-DD" 文字列で扱う（タイムゾーンずれ防止） */
export function dateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseKey(a).getTime() - parseKey(b).getTime()) / 86400000)
}

/** 週の開始日（月曜） */
export function weekStart(key: string): string {
  const d = parseKey(key)
  const dow = (d.getDay() + 6) % 7
  return addDays(key, -dow)
}

export function monthStart(key: string): string {
  return key.slice(0, 8) + '01'
}

export function rangeKeys(start: string, end: string): string[] {
  const out: string[] = []
  for (let k = start; k <= end; k = addDays(k, 1)) out.push(k)
  return out
}

export function lastNDays(end: string, n: number): string[] {
  return rangeKeys(addDays(end, -(n - 1)), end)
}

export function formatJa(key: string, withDow = true): string {
  const d = parseKey(key)
  const dow = '日月火水木金土'[d.getDay()]
  return `${d.getMonth() + 1}/${d.getDate()}${withDow ? `（${dow}）` : ''}`
}

/** "YYYY-MM-DDTHH:mm" のローカル日時差（分） */
export function minutesBetween(start: string, end: string): number {
  const p = (s: string) => {
    const [d, t] = s.split('T')
    const [y, m, day] = d.split('-').map(Number)
    const [hh, mm] = t.split(':').map(Number)
    return new Date(y, m - 1, day, hh, mm).getTime()
  }
  return Math.round((p(end) - p(start)) / 60000)
}

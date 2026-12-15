import { useEffect, useState } from 'react'
import { useStore } from './state/store'
import { Home, SettingsButton } from './ui/Home'
import { Record, type RecordTab } from './ui/Record'
import { History } from './ui/History'
import { Dex } from './ui/Dex'
import { Analysis } from './ui/Analysis'
import { Settings } from './ui/Settings'
import { Icon, Logo } from './ui/common'

type Tab = 'home' | 'record' | 'history' | 'dex' | 'analysis' | 'settings'

const TABS: { id: Exclude<Tab, 'settings'>; label: string; icon: string }[] = [
  { id: 'home', label: 'ホーム', icon: 'home' },
  { id: 'history', label: '履歴', icon: 'list' },
  { id: 'record', label: '記録', icon: 'plus' },
  { id: 'dex', label: '図鑑', icon: 'book' },
  { id: 'analysis', label: '分析', icon: 'chart' },
]

export function App() {
  const { data, toast, warning, dismissWarning } = useStore()
  const [tab, setTab] = useState<Tab>('home')
  const [sub, setSub] = useState<RecordTab>('meal')

  useEffect(() => {
    const t = data.settings.theme
    if (t === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = t
    const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1312' : '#f4f6f5')
  }, [data.settings.theme])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [tab])

  const go = (t: string, s?: string) => {
    setTab(t as Tab)
    if (s) setSub(s as RecordTab)
  }

  return (
    <>
      <main className="app">
        {tab !== 'settings' && (
          <header className="topbar">
            <div className="brand"><Logo /><div>HEALTH QUEST<small>GUT · BODY · HABITS</small></div></div>
            <div className="spacer" />
            <SettingsButton onClick={() => setTab('settings')} />
          </header>
        )}
        {warning && <div className="note warn" role="alert" style={{ marginBottom: 12 }}>{warning} <button className="btn sm ghost" onClick={dismissWarning}>OK</button></div>}
        {tab === 'home' && <Home go={go} />}
        {tab === 'record' && <Record sub={sub} setSub={setSub} />}
        {tab === 'history' && <History />}
        {tab === 'dex' && <Dex />}
        {tab === 'analysis' && <Analysis />}
        {tab === 'settings' && <Settings onBack={() => setTab('home')} />}
      </main>
      <div className="tabbar">
        <nav aria-label="メインメニュー">
          {TABS.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>
              {t.id === 'record' ? <span className="rec"><Icon name="plus" /></span> : <Icon name={t.icon} />}
              {t.id !== 'record' && t.label}
            </button>
          ))}
        </nav>
      </div>
      {toast && <div className="toast" role="status" data-testid="toast">{toast}</div>}
    </>
  )
}

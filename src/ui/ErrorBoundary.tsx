import { Component, type ReactNode } from 'react'

/** 描画エラーで画面が真っ白にならないようにする。保存データには触れない */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="app">
        <div className="card stack" role="alert">
          <b>表示中にエラーが発生しました</b>
          <div className="tiny">記録データは端末に保存されたままです。再読み込みしてください。</div>
          <pre className="tiny" style={{ whiteSpace: 'pre-wrap' }}>{this.state.error.message}</pre>
          <button className="btn primary" onClick={() => location.reload()}>再読み込み</button>
        </div>
      </div>
    )
  }
}

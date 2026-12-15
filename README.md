# HEALTH QUEST（旧 GUT QUEST）

食事・睡眠・運動・生活習慣をゲーム感覚で記録し、6つのステータス（腸活・栄養・睡眠・筋トレ・活動量・生活習慣）として振り返るPWAです。データは端末内（localStorage）だけに保存されます。

## 起動

```bash
npm install
npm run dev        # 開発サーバー（http://localhost:5173）
npm run build      # 食品DB生成 → 型チェック → 本番ビルド（dist/）
npm run preview    # 本番ビルドを確認（http://localhost:4173）
npm test           # 単体テスト（Vitest）
npm run test:e2e   # E2Eテスト（preview 起動中に実行。Playwright / iPhone 13 相当）
```

## 構成

| パス | 役割 |
|---|---|
| `data/source/` | 文部科学省「日本食品標準成分表（八訂）増補2023年」のCSV（CC BY 4.0 で整形されたもの） |
| `scripts/food-curation.mjs` | 収録食品の選定と、アプリ独自の属性（別名・発酵・全粒穀物・多様性キー・目安量） |
| `scripts/build-food-db.mjs` | CSV＋キュレーション → `src/data/foods.generated.json`（食品番号で照合） |
| `src/domain/config.ts` | **評価基準・目標の初期値・ポイント表の一元管理**（出典つき） |
| `src/domain/parser.ts` / `units.ts` | 食事テキストの解析、単位→重量換算（推定区分つき） |
| `src/domain/gut.ts` | 腸活5項目（食物繊維・多様性・発酵・全粒穀物・バランス） |
| `src/domain/health.ts` | 栄養・睡眠・筋トレ・活動量・生活習慣の評価 |
| `src/domain/engine.ts` | 日別集計、XP・レベル、連続記録、週間チャレンジ、実績、図鑑 |
| `src/domain/analysis.ts` | 横断分析（相関係数・時間差） |
| `src/storage/` | 保存形式（スキーマv2）、v1(GUT QUEST)からの移行、JSON入出力 |
| `src/ui/` | 画面 |

## 設計上の約束
- 栄養値は成分表の値のみ。未測定は「不明」、成分表の括弧付きの値・目安量からの換算・複合料理は「推定」と表示する。
- ポイントはアプリ独自の指標。目標で頭打ちにし、マイナスはなし。未記録日は0点ではなく「未記録」として扱う。
- 筋トレは週単位で評価し、休息日も記録・評価する。目標回数を超えた分や、重量・回数の多さはポイントにならない。
- 相関は因果関係を示さない旨を、分析画面に常に表示する。

## iPhoneで使う
HTTPSで配信する必要があります（`dist/` を GitHub Pages・Netlify・Vercel などに置く）。Safariで開いて、共有ボタンから「ホーム画面に追加」を選びます。

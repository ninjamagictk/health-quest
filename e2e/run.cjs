/**
 * E2E テスト（iPhone 相当の画面で実際に操作する）
 *   前提: npm run build && npm run preview （http://localhost:4173）
 *   実行: npm run test:e2e
 */
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const SHOTS = path.join(__dirname, 'screenshots')
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
async function step(name, fn) {
  try {
    await fn()
    results.push(['✔', name])
    console.log('✔', name)
  } catch (e) {
    results.push(['✘', name, e.message])
    console.log('✘', name, '\n   ', e.message.split('\n').slice(0, 6).join('\n    '))
  }
}

async function noHorizontalOverflow(page, label) {
  const { sw, iw, offenders } = await page.evaluate(() => {
    const iw = window.innerWidth
    const offenders = [...document.querySelectorAll('body *')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > iw + 1 || r.left < -1) && !el.closest('.scroll-x') && !el.closest('.hero') /* hero は overflow:hidden で装飾を切り取る */ })
      .slice(0, 5).map((el) => `${el.tagName}.${el.className}`)
    return { sw: document.documentElement.scrollWidth, iw, offenders }
  })
  assert.ok(sw <= iw, `${label}: 横スクロール発生 scrollWidth=${sw} > ${iw} ${offenders.join(', ')}`)
  assert.equal(offenders.length, 0, `${label}: はみ出し要素 ${offenders.join(', ')}`)
}

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('dialog', (d) => d.accept())
  // 2026-12-15 08:00 JST に固定（日付切り替えテストのため時計を制御）
  await page.clock.install({ time: new Date('2026-12-15T08:00:00+09:00') })
  await page.goto(BASE)

  await step('初回起動: ホームが表示され、全ステータスが「未記録」', async () => {
    await page.getByText("TODAY'S STATUS").waitFor()
    for (const id of ['gut', 'nutrition', 'sleep', 'strength', 'activity', 'lifestyle']) {
      assert.match(await page.getByTestId(`status-${id}`).innerText(), /未記録/)
    }
    assert.equal(await page.getByTestId('level').innerText(), '1')
    await page.screenshot({ path: path.join(SHOTS, '01-home-empty.png') })
  })

  await step('食事登録: 入力例を認識し、量・推定区分を表示する', async () => {
    await page.getByTestId('tab-record').click()
    await page.getByTestId('meal-text').fill('朝食：大麦ご飯150g、納豆1パック、卵1個、キムチ30g')
    await page.getByTestId('analyze').click()
    const items = page.getByTestId('item')
    assert.equal(await items.count(), 4)
    const texts = await items.allInnerTexts()
    assert.match(texts[0], /麦ごはん/); assert.match(texts[0], /150g/); assert.match(texts[0], /入力値/)
    assert.match(texts[1], /納豆/); assert.match(texts[1], /45g/); assert.match(texts[1], /推定（目安量換算）/)
    assert.match(texts[2], /鶏卵/)
    assert.match(texts[3], /キムチ/)
    assert.equal(await page.getByTestId('meal-type').inputValue(), 'breakfast')
    await page.screenshot({ path: path.join(SHOTS, '02-meal-recognized.png'), fullPage: true })
  })

  await step('食材の編集・削除: 納豆を2パックに変更、卵を削除して保存', async () => {
    const natto = page.getByTestId('item').nth(1)
    await natto.getByTestId('item-amount').fill('2')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=item]')[1].innerText.includes('90g'))
    await page.getByTestId('item').nth(2).getByTestId('remove-item').click()
    assert.equal(await page.getByTestId('item').count(), 3)
    await noHorizontalOverflow(page, '記録画面')
    await page.getByTestId('save-meal').click()
    await page.getByTestId('toast').filter({ hasText: '3品目を記録しました' }).waitFor()
  })

  await step('未登録食品は栄養を捏造せず「不明」として扱う', async () => {
    await page.getByTestId('meal-text').fill('ドラゴンフルーツ100g')
    await page.getByTestId('analyze').click()
    const t = await page.getByTestId('item').first().innerText()
    assert.match(t, /食品データなし/)
    assert.match(t, /食物繊維総量 不明/)
    await page.getByTestId('item').first().getByTestId('remove-item').click()
  })

  await step('ポイント計算がホームに反映される', async () => {
    await page.getByTestId('tab-home').click()
    const ferm = await page.getByTestId('gut-fermented').innerText()
    assert.match(ferm, /100/) // 納豆90g + キムチ30g = 2回 → 目標2回で100点
    const fiber = await page.getByTestId('gut-fiber').innerText()
    // 麦ごはん150g 3.465g + 納豆90g 8.55g + キムチ30g 0.66g = 12.675g → 12.675/20 = 63.4% → 63点
    assert.match(fiber, /12\.7g/)
    assert.match(fiber, /63 点/)
    const pts = await page.getByTestId('today-points').innerText()
    assert.ok(Number(pts.match(/\d+/)[0]) > 0, pts)
    await page.getByTestId('gut-fiber').click()
    const detail = await page.getByTestId('gut-detail').innerText()
    assert.match(detail, /評価の根拠/); assert.match(detail, /納豆/)
    await page.getByRole('button', { name: '閉じる' }).click()
  })

  await step('睡眠・運動・生活の記録', async () => {
    await page.getByTestId('tab-record').click()
    await page.getByRole('button', { name: '睡眠' }).click()
    await page.getByTestId('bed').fill('23:30')
    await page.getByTestId('wake').fill('06:30')
    assert.equal(await page.getByTestId('sleep-duration').innerText(), '7時間')
    await page.getByRole('button', { name: '4', exact: true }).click()
    await page.getByTestId('save-sleep').click()

    await page.getByRole('button', { name: '運動' }).click()
    await page.getByTestId('add-strength').click()
    await page.getByTestId('ex-name').fill('スクワット')
    await page.getByTestId('ex-weight').fill('60')
    await page.getByTestId('add-cardio').click()
    await page.getByTestId('save-workout').click()

    await page.getByRole('button', { name: '生活' }).click()
    await page.getByTestId('steps').fill('9000')
    await page.getByTestId('water').fill('1300')
    await page.getByTestId('weight').fill('65.2')
    await page.getByTestId('save-life').click()
    await page.screenshot({ path: path.join(SHOTS, '03-life-form.png'), fullPage: true })

    await page.getByTestId('tab-home').click()
    for (const id of ['sleep', 'strength', 'activity', 'lifestyle']) {
      assert.doesNotMatch(await page.getByTestId(`status-${id}`).innerText(), /未記録/, id)
    }
    assert.match(await page.getByTestId('status-sleep').innerText(), /7時間/)
    await page.screenshot({ path: path.join(SHOTS, '04-home-recorded.png'), fullPage: true })
  })

  await step('データ保存: 再読み込みしても残る', async () => {
    const before = await page.getByTestId('today-points').innerText()
    await page.reload()
    await page.getByText("TODAY'S STATUS").waitFor()
    assert.equal(await page.getByTestId('today-points').innerText(), before)
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('health-quest:data')))
    assert.equal(stored.schemaVersion, 2)
    assert.equal(stored.meals.length, 1)
    assert.equal(stored.meals[0].items.length, 3)
    assert.equal(stored.sleep.length, 1)
    assert.ok(stored.dailySummaries['2026-12-15'], '日別スコアが保存されている')
    assert.ok(stored.achievements['first-meal'], '実績が保存されている')
  })

  await step('履歴から食材を編集・削除し、保存される', async () => {
    await page.getByTestId('tab-history').click()
    await page.getByTestId('history-meal').first().click()
    const dlg = page.getByRole('dialog')
    assert.equal(await dlg.getByTestId('item').count(), 3)
    await dlg.getByTestId('item').nth(2).getByTestId('item-amount').fill('50') // キムチ 30g → 50g
    await dlg.getByTestId('item').nth(0).getByTestId('remove-item').click() // 麦ごはんを削除
    await dlg.getByTestId('save-meal').click()
    await page.reload()
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('health-quest:data')))
    const items = stored.meals[0].items
    assert.deepEqual(items.map((i) => i.name), ['納豆', 'キムチ'])
    assert.equal(items[1].grams, 50)
    assert.equal(items[1].amountStatus, 'entered')
  })

  await step('図鑑: NEW表示 → 開くと既読になる', async () => {
    await page.getByTestId('tab-dex').click()
    // 履歴で麦ごはんを削除したので 納豆・キムチ の2種類
    assert.equal((await page.getByTestId('dex-count').innerText()).replace(/\s/g, ''), '2種類')
    const cards = page.getByTestId('dex-card')
    assert.match(await cards.first().innerText(), /NEW/)
    await page.screenshot({ path: path.join(SHOTS, '05-dex.png'), fullPage: true })
    await cards.filter({ hasText: '納豆' }).click()
    await page.getByRole('dialog').getByText('食品番号 04046').waitFor()
    await page.getByRole('button', { name: '閉じる' }).click()
    assert.doesNotMatch(await cards.filter({ hasText: '納豆' }).innerText(), /NEW/)
  })

  await step('分析画面: 期間切り替え・横断分析の注意書き', async () => {
    await page.getByTestId('tab-analysis').click()
    for (const r of ['30日間', '90日間', '7日間']) await page.getByRole('button', { name: r }).click()
    const corr = await page.getByTestId('correlation').innerText()
    assert.match(corr, /因果関係/)
    assert.match(await page.getByTestId('corr-text').innerText(), /計算していません/)
    await page.screenshot({ path: path.join(SHOTS, '06-analysis.png'), fullPage: true })
  })

  await step('設定: 目標値の変更がスコアに反映される', async () => {
    await page.getByTestId('tab-home').click()
    const before = await page.getByTestId('gut-fiber').innerText()
    await page.getByRole('button', { name: '設定' }).click()
    await page.getByTestId('goal-gut-fiberG').fill('10')
    await page.getByRole('button', { name: '‹ 戻る' }).click()
    const after = await page.getByTestId('gut-fiber').innerText()
    assert.notEqual(after, before)
    assert.match(after, /目標 10g/)
  })

  await step('JSONエクスポート → インポートで復元できる', async () => {
    await page.getByRole('button', { name: '設定' }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()])
    const file = path.join(SHOTS, '..', 'export-test.json')
    await dl.saveAs(file)
    const json = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(json.meals.length, 1)
    await page.getByRole('button', { name: 'すべてのデータを削除' }).click()
    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('health-quest:data')))
    assert.equal(stored.meals.length, 0)
    await page.getByTestId('import-file').setInputFiles(file)
    await page.getByText('インポートしました').waitFor()
    stored = await page.evaluate(() => JSON.parse(localStorage.getItem('health-quest:data')))
    assert.equal(stored.meals.length, 1)
    assert.equal(stored.sleep.length, 1)
    fs.unlinkSync(file)
  })

  await step('日付の切り替わり: 翌日になると今日の記録が0から始まり、前日分は履歴に残る', async () => {
    await page.getByRole('button', { name: '‹ 戻る' }).click()
    await page.clock.fastForward('24:00:00') // 2026-12-16 08:00
    await page.waitForFunction(() => document.body.innerText.includes('12/16'), null, { timeout: 5000 })
    assert.equal(await page.getByTestId('today-points').innerText(), '今日 +0 pt')
    assert.match(await page.getByTestId('status-gut').innerText(), /未記録/)
    // 筋トレは週単位評価のため翌日も下がらない
    assert.doesNotMatch(await page.getByTestId('status-strength').innerText(), /未記録/)
    await page.getByTestId('tab-history').click()
    await page.getByTestId('day-2026-12-15').waitFor()
  })

  await step('料理名: カレーライスは組み合わせの推定値、カレーパンは他の食品に寄せず未確定', async () => {
    await page.getByTestId('tab-record').click()
    await page.getByTestId('meal-text').fill('カレーライス、唐揚げ3個、カレーパン')
    await page.getByTestId('analyze').click()
    const items = page.getByTestId('item')
    assert.equal(await items.count(), 3)
    const t = await items.allInnerTexts()
    assert.match(t[0], /カレーライス（ポーク）/); assert.match(t[0], /380g/); assert.match(t[0], /ごはん200g＋ポークカレー180g/); assert.match(t[0], /推定/)
    assert.match(t[1], /鶏の唐揚げ/); assert.match(t[1], /75g/); assert.match(t[1], /成分表 18054/)
    assert.match(t[2], /食品データなし/)
    await page.screenshot({ path: path.join(SHOTS, '10-dish.png'), fullPage: true })
    for (let i = 0; i < 3; i++) await items.first().getByTestId('remove-item').click()
  })

  await step('かんたん入力: 前回と同じ・いつもの食事・よく食べる食品', async () => {
    await page.getByTestId('quick-add').waitFor()
    const same = page.getByTestId('same-as-last')
    assert.match(await same.innerText(), /前回の朝食と同じ/)
    await same.click()
    const items = page.getByTestId('item')
    assert.equal(await items.count(), 2)
    const t = await items.allInnerTexts()
    assert.match(t[0], /納豆/); assert.match(t[0], /90g/) // 前回の量（2パック）
    assert.match(t[1], /キムチ/); assert.match(t[1], /50g/)
    assert.ok(await page.getByTestId('frequent-chip').count() >= 2)
    await page.getByTestId('open-save-template').click()
    await page.getByTestId('template-name').fill('平日の朝')
    await page.getByTestId('save-template').click()
    await page.getByTestId('toast').filter({ hasText: '「平日の朝」を登録しました' }).waitFor()
    await page.getByTestId('save-meal').click()
    await page.getByTestId('toast').filter({ hasText: '2品目を記録しました' }).waitFor()
    await page.getByTestId('template-chip').filter({ hasText: '平日の朝' }).click()
    assert.equal(await items.count(), 2)
    await page.getByTestId('frequent-chip').filter({ hasText: '納豆' }).waitFor()
    assert.match(await page.getByTestId('frequent-chip').filter({ hasText: '納豆' }).innerText(), /✓/)
    await page.screenshot({ path: path.join(SHOTS, '11-quick-add.png'), fullPage: true })
    await page.reload()
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('health-quest:data')))
    assert.equal(stored.templates.length, 1)
    assert.equal(stored.templates[0].items.length, 2)
    assert.equal(stored.meals.filter((m) => m.date === '2026-12-16').length, 1)
  })

  await step('iPhone相当の画面幅で表示が崩れない（全画面・375/390/430px）', async () => {
    for (const vp of [{ width: 375, height: 667 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(vp)
      for (const t of ['home', 'record', 'history', 'dex', 'analysis']) {
        await page.getByTestId(`tab-${t}`).click()
        await noHorizontalOverflow(page, `${t} @${vp.width}px`)
      }
      await page.getByTestId('tab-home').click()
      await page.getByRole('button', { name: '設定' }).click()
      await noHorizontalOverflow(page, `settings @${vp.width}px`)
      await page.getByRole('button', { name: '‹ 戻る' }).click()
    }
    await page.setViewportSize({ width: 390, height: 844 })
  })

  await step('ダークモード表示', async () => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByTestId('tab-home').click()
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    assert.equal(bg, 'rgb(14, 19, 18)')
    await page.screenshot({ path: path.join(SHOTS, '07-home-dark.png'), fullPage: true })
    await page.emulateMedia({ colorScheme: 'light' })
  })

  await step('PWA: manifest と Service Worker', async () => {
    const m = await (await page.request.get(BASE + 'manifest.webmanifest')).json()
    assert.equal(m.display, 'standalone')
    const sw = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state ?? (await navigator.serviceWorker.ready).active.state)
    assert.equal(sw, 'activated')
  })

  await step('コンソールエラーなし', async () => {
    assert.deepEqual(errors, [])
  })

  await browser.close()
  const failed = results.filter((r) => r[0] === '✘')
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})()

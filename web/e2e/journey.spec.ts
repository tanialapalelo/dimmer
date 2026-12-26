import { expect, test } from '@playwright/test'

const code = process.env.INVITE_CODE ?? ''

test('a goal from setup to another phone', async ({ page, browser }) => {
  test.skip(!code, 'set INVITE_CODE to the code that `make try` printed')
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  await page.goto('/')
  await page.getByLabel('Invite code or restore link').fill(code)
  await page.getByRole('button', { name: 'Join' }).click()

  // A real PNG, so the browser's own shrinking runs.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 2400
    c.height = 1600
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#e0442e'
    ctx.fillRect(0, 0, 2400, 1600)
    return c.toDataURL('image/png').split(',')[1]!
  })
  await page.getByLabel('Goal', { exact: true }).fill('Run a 10K')
  await page.getByRole('button', { name: 'Suggest pieces' }).click()
  await page.getByRole('button', { name: '7 times a week' }).click()
  await page.getByText('Steps, sentence and photo').click()
  await page.getByLabel('Photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Low energy').fill('Walk for 10 minutes')
  await page.getByRole('button', { name: 'Save goal' }).click()

  // The board shows the sentence Dimmer wrote, and every picture on it loads.
  const board = page.getByRole('region', { name: 'Vision board' })
  await expect(board).toContainText('I run far and enjoy it.')
  await expect.poll(() => board.locator('img').evaluateAll((all) => (all as HTMLImageElement[]).filter((img) => !img.naturalWidth).length)).toBe(0)

  // Today asks for the smallest piece, and finishing it ticks it off.
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(page.getByRole('heading', { name: 'Run and walk for 20 minutes' })).toBeVisible()
  await page.getByRole('button', { name: 'Low energy' }).click()
  await expect(page.getByRole('heading', { name: 'Walk for 10 minutes' })).toBeVisible()
  await page.getByRole('button', { name: 'Medium energy' }).click()
  await page.getByRole('button', { name: 'Done: Run a 10K' }).click()
  await expect(page.getByText('Done, 1 step so far')).toBeVisible()
  await page.getByRole('button', { name: 'Goals' }).click()
  await expect(page.getByRole('checkbox', { name: 'Run and walk for 20 minutes' })).toBeChecked()

  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page.getByRole('list', { name: 'Goals by priority' })).toContainText('Run a 10KCloser')

  // A goal with a number, checked in once.
  await page.getByRole('button', { name: 'Goals' }).click()
  await page.getByRole('button', { name: 'Add a goal' }).click()
  await page.getByLabel('Goal', { exact: true }).fill('Save money')
  await page.getByRole('button', { name: 'With a number' }).click()
  await page.getByLabel('Goal number').fill('1.000')
  await page.getByRole('button', { name: 'Save goal' }).click()
  await page.getByRole('button', { name: 'Review' }).click()
  await page.getByRole('button', { name: 'Check in' }).click()
  await page.getByLabel(/^Save money, in IDR/).fill('250')
  await page.getByRole('button', { name: 'Save check-in' }).click()
  await expect(page.getByRole('list', { name: 'Goals by priority' })).toContainText('250 IDR of 1,000 IDR, +250 IDR this week')

  // "Not today" takes the step off today's plan, but not away.
  await page.getByRole('button', { name: 'Today' }).click()
  const later = page.getByRole('button', { name: 'Not today: Save money' })
  if (await later.isVisible()) await later.click() // it may be planned for another day already
  await expect(page.getByRole('button', { name: '1 more goal, not planned today' })).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Make a restore link' }).click()
  const link = await page.getByLabel('Your restore link').inputValue()

  const other = await browser.newContext()
  const phone = await other.newPage()
  await phone.goto(link)
  await phone.getByRole('button', { name: 'Open my board here' }).click()
  await expect(phone.getByRole('region', { name: 'Vision board' })).toBeVisible()
  expect(phone.url()).not.toContain('#')
  const photo = await phone.locator('img[src^="/api/goals/"]').first().evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  })
  expect(photo).toEqual([1080, 720])
  // Two goals on one day share its square side by side.
  await phone.evaluate(async () => {
    const [, second] = await (await fetch('/api/goals')).json()
    await fetch(`/api/goals/${second.id}/done`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: 'low' }) })
  })
  await phone.reload()
  await phone.getByRole('button', { name: 'Review' }).click()
  await phone.getByRole('button', { name: 'Month', exact: true }).click()
  const pictures = phone.locator('.calendar [aria-current] img')
  await expect(pictures).toHaveCount(2)
  const [left, right] = await pictures.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()))
  expect(right.x).toBeGreaterThanOrEqual(left.right)
  expect(right.y).toBe(left.y)
  await other.close()
  expect(problems).toEqual([])

  // Chrome itself says whether the app can be installed.
  const devtools = await page.context().newCDPSession(page)
  expect((await devtools.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])

  // Without a connection the board still opens, photo included.
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('app')).keys()).length)).toBeGreaterThan(2)
  await page.context().setOffline(true)
  await page.goto('/#today')
  await page.reload()
  await expect(page.getByText('No connection.')).toBeVisible()
  await expect(page.getByText('Done, 1 step so far')).toBeVisible()
  await expect.poll(() => page.locator('.band img[src^="/api/goals/"]').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080)
  await page.getByRole('button', { name: 'Done: Run a 10K' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your connection')
  await page.context().setOffline(false)
  await expect(page.getByText('No connection.')).toBeHidden({ timeout: 15_000 })
})

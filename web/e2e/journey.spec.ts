import { expect, test } from '@playwright/test'

const code = process.env.INVITE_CODE ?? ''

test('a goal from setup to another phone', async ({ page, browser }) => {
  test.skip(!code, 'set INVITE_CODE to the code that `make try` printed')
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  const start = await page.goto('/')
  expect(start!.status()).toBe(200)
  // A visitor sees what Dimmer is, and can try a day.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Your 20\d\d vision board/)
  await page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run 5 km' }).click()
  await expect(page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run 5 km' })).toBeChecked()
  await page.getByLabel('Invite code or restore link').fill(code)
  await page.getByRole('button', { name: 'Join' }).click()

  // The way back comes first, then the ideas.
  await expect(page.getByLabel('Your restore link')).toHaveValue(/\/restore#./)
  await page.getByRole('button', { name: 'I saved it, go on' }).click()
  await page.getByRole('button', { name: 'Write my own goal' }).click()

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
  await page.getByLabel('What do you want?').fill('Run a 10K')
  await page.getByRole('button', { name: '7 times a week' }).click()
  await page.getByLabel('Photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('On a low energy day').fill('Walk for 10 minutes')
  await page.getByRole('button', { name: 'Save goal' }).click()

  await page.getByRole('button', { name: 'Board' }).click()
  // The board shows the sentence Dimmer wrote, and every picture on it loads.
  const board = page.getByRole('region', { name: 'Vision board' })
  await expect(board).toContainText('I run far and enjoy it.')
  await board.locator('img').evaluateAll(async (all) => { for (const img of all) { img.scrollIntoView(); await new Promise((r) => setTimeout(r, 50)) } })
  await expect.poll(() => board.locator('img').evaluateAll((all) => (all as HTMLImageElement[]).filter((img) => !img.naturalWidth).length)).toBe(0)

  // Moved by hand it stays that way, also after opening the app again. Its own photo is on it.
  await page.getByRole('button', { name: 'Arrange' }).click()
  const arranging = page.getByRole('region', { name: 'Arrange your board' })
  await page.getByLabel('Your photos').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Your words').fill('Me, at the finish') // one new photo can get words right away
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(arranging.getByRole('button', { name: 'Me, at the finish' })).toBeVisible()
  await expect(page.getByText('Tap one to change')).toBeVisible()
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.width, height: 4000 }) // everything in view, so nothing scrolls while dragging
  const spots = () => arranging.getByRole('listitem').getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
  const untouched = await spots()
  await arranging.getByRole('button', { name: 'Run a 10K, progress' }).dragTo(arranging.getByRole('button', { name: 'I run far and enjoy it.' }))
  const trades: Record<string, string> = { 'Run a 10K, progress': 'I run far and enjoy it.', 'I run far and enjoy it.': 'Run a 10K, progress' }
  await expect.poll(spots).toEqual(untouched.map((name) => trades[name!] ?? name))
  await page.setViewportSize(size)
  // The words on a photo are changed on the real server, and changed back.
  for (const [from, to] of [['I run far and enjoy it.', 'I run at sunrise.'], ['I run at sunrise.', 'I run far and enjoy it.']] as const) {
    await arranging.getByRole('button', { name: from }).click()
    await page.getByRole('button', { name: 'Change words' }).click()
    await page.getByLabel('Your words').fill(to)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(arranging.getByRole('button', { name: to })).toBeVisible()
  }
  await arranging.getByRole('button', { name: 'Small steps count.' }).click()
  await page.getByRole('button', { name: 'Take off' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(board).not.toContainText('Small steps count.')
  const order = () => board.getByRole('listitem').evaluateAll((all) => all.map((li) => li.textContent || li.querySelector('img')?.getAttribute('src')))
  const arranged = await order()
  await page.reload()
  await page.getByRole('button', { name: 'Board' }).click()
  await expect(board).toBeVisible()
  expect(await order()).toEqual(arranged)

  // A picture opens, and the browser's own back button closes it again.
  await board.getByRole('button', { name: 'I run far and enjoy it.' }).click()
  await expect(page.getByRole('button', { name: 'Open this goal' })).toBeVisible()
  await page.goBack()
  await expect(board).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('list', { name: 'To do today' })).toBeVisible()

  // Today asks for the smallest piece, and finishing it ticks it off.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Run and walk for 20 minutes, Run a 10K' })).toBeVisible()
  await page.getByRole('button', { name: 'Low', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run a 10K' })).toBeVisible()
  await page.getByRole('button', { name: 'Medium', exact: true }).click()
  // Something of one's own, next to the goal's step.
  await page.getByLabel('Add a to-do').fill('Buy running shoes')
  await page.getByLabel('For which goal?').selectOption({ label: 'For: Run a 10K' })
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Buy running shoes, Run a 10K' }).click()
  await expect(page.getByText('1 of 2 done')).toBeVisible()
  // Started with the timer, finished from it, with a note about how it went.
  await page.getByRole('button', { name: 'Timer: Run a 10K' }).click()
  await page.getByRole('button', { name: '5 minutes', exact: true }).click()
  await expect(page.getByRole('timer')).toHaveText(/^4:5\d$/)
  await page.reload()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Timer is running: Run a 10K' }).click()
  await page.getByRole('button', { name: 'I did it' }).click()
  await expect(page.getByText('Run a 10K, 1 step so far')).toBeVisible()
  await page.getByRole('button', { name: 'Write a note: Run a 10K' }).click()
  await page.getByLabel('How did it go? Run a 10K').fill('It rained, and I went anyway')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Change your note: It rained, and I went anyway' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Streak' })).toContainText(/This week is safe|week/)
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Run and walk for 20 minutes' })).toBeChecked()

  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Am I closer?' }).click()
  await expect(page.getByRole('list', { name: 'Goals by priority' })).toContainText('Run a 10KCloser')
  await expect(page.getByRole('region', { name: 'What you wrote' })).toContainText('It rained, and I went anyway')

  // A goal with a number, checked in once.
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Add a goal' }).click()
  await page.getByLabel('What do you want?').fill('Save money')
  await page.getByRole('button', { name: 'With a number' }).click()
  await page.getByLabel('Goal number').fill('1.000')
  await page.getByRole('button', { name: 'Save goal' }).click()
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Am I closer?' }).click()
  await page.getByRole('button', { name: 'Check in' }).click()
  await page.getByLabel(/^Save money, in IDR/).fill('250')
  await page.getByRole('button', { name: 'Save check-in' }).click()
  await expect(page.getByRole('list', { name: 'Goals by priority' })).toContainText('250 IDR of 1,000 IDR, +250 IDR this week')

  // "Not today" takes the step off today's plan, but not away.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  const later = page.getByRole('button', { name: 'Not today: Save money' })
  await expect(page.getByRole('list', { name: 'To do today' })).toBeVisible()
  if (await later.isVisible()) await later.click() // it may be planned for another day already
  await expect(page.getByRole('button', { name: 'Do something extra' })).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  // The calendar can be read without signing in, until its link is turned off.
  await page.getByRole('button', { name: 'Make a calendar link' }).click()
  const feed = await page.getByLabel('Your calendar link').inputValue()
  const stranger = await browser.newContext()
  const calendar = await stranger.request.get(feed)
  expect(calendar.headers()['content-type']).toContain('text/calendar')
  expect(await calendar.text()).toMatch(/^BEGIN:VCALENDAR[\s\S]*Run a 10K/)
  await page.getByRole('button', { name: 'Turn off the calendar link' }).click()
  await expect(page.getByRole('button', { name: 'Make a calendar link' })).toBeVisible()
  expect((await stranger.request.get(feed)).status()).toBe(404)
  await stranger.close()
  await page.getByRole('button', { name: 'Make a restore link' }).click()
  const link = await page.getByLabel('Your restore link').inputValue()

  const other = await browser.newContext()
  const phone = await other.newPage()
  await phone.goto(link)
  await phone.getByRole('button', { name: 'Open my board here' }).click()
  await expect(phone.getByRole('list', { name: 'To do today' })).toBeVisible()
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
  await phone.getByRole('button', { name: 'Goals', exact: true }).click()
  await phone.getByRole('button', { name: 'Am I closer?' }).click()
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
  await expect(page.getByText('Run a 10K, 1 step so far')).toBeVisible()
  await expect.poll(() => page.locator('.todos img[src^="/api/goals/"]').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080)
  await page.getByRole('checkbox', { name: 'Run and walk for 20 minutes, Run a 10K' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your connection')
  await page.context().setOffline(false)
  await expect(page.getByText('No connection.')).toBeHidden({ timeout: 15_000 })
})

test('three goals from ideas, a picture to share, in Indonesian, and leaving', async ({ page }) => {
  test.skip(!code, 'set INVITE_CODE to the code that `make try` printed')
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  await page.goto('/')
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click()
  await page.getByLabel('Kode undangan atau link pemulihan').fill(code)
  await page.getByRole('button', { name: 'Gabung' }).click()
  const link = await page.getByLabel('Link pemulihanmu').inputValue()
  await page.getByRole('button', { name: 'Sudah kusimpan, lanjut' }).click()
  for (const name of ['Menabung', 'Olahraga rutin', 'Lebih banyak membaca buku']) await page.getByRole('button', { name }).click()
  await page.getByRole('button', { name: 'Mulai dengan 3 tujuan' }).click()
  await expect(page.getByRole('region', { name: 'Vision board' })).toContainText('Aku membaca sebelum membuka HP.')

  // The picture is drawn for real, and taking a goal off changes it.
  await page.getByRole('button', { name: 'Bagikan' }).click()
  const poster = page.getByRole('img', { name: 'Papanmu jadi gambar' })
  await expect(poster).toBeVisible()
  expect(await poster.evaluate(async (img: HTMLImageElement) => { await img.decode(); return img.naturalHeight })).toBeGreaterThan(1000)
  const before = await poster.getAttribute('src')
  await page.getByRole('button', { name: 'Aku membaca sebelum membuka HP.' }).click()
  await page.getByRole('button', { name: 'Sembunyikan tujuan ini' }).click()
  await expect(poster).not.toHaveAttribute('src', before!)
  await expect(page.getByRole('button', { name: 'Tampilkan lagi: Lebih banyak membaca buku' })).toBeVisible()
  await page.getByRole('button', { name: 'Laptop' }).click()
  await expect.poll(() => poster.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1920, 1080])
  const picture = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Simpan gambar' }).click()
  expect((await picture).suggestedFilename()).toMatch(/^dimmer-20\d\d\.jpg$/)

  // Everything can be taken along, and then deleted for good.
  await page.getByRole('button', { name: 'Pengaturan' }).click()
  const all = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh semuanya' }).click()
  expect((await all).suggestedFilename()).toBe('dimmer.zip')
  await page.getByRole('button', { name: 'Hapus akunku' }).click()
  await page.getByRole('button', { name: 'Ya, hapus semuanya' }).click()
  await page.getByLabel('Kode undangan atau link pemulihan').fill(link)
  await page.getByRole('button', { name: 'Gabung' }).click()
  await expect(page.getByRole('alert')).toHaveText('Link atau sesi ini sudah tidak berlaku.')
  expect(problems).toEqual([])
})

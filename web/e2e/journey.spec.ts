import { expect, test } from '@playwright/test'

test('a goal from setup to another phone', async ({ page, browser }) => {
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  const start = await page.goto('/')
  expect(start!.status()).toBe(200)
  // A visitor sees what Dimmer is, and can try a day.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Your 20\d\d vision board/)
  await page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run 5 km' }).click()
  await expect(page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run 5 km' })).toBeChecked()
  await page.getByRole('button', { name: 'Start my board' }).click()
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
  await page.getByRole('button', { name: /^Do it every week/ }).click()
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    const button = page.getByRole('button', { name: day, exact: true })
    if (await button.getAttribute('aria-pressed') === 'false') await button.click()
  }
  await expect(page.getByText('You chose these days.')).toBeVisible()
  await page.getByLabel('Photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByRole('button', { name: 'Save goal' }).click()

  // With a goal there is something to lose, so the way back comes now.
  await expect(page.getByLabel('Your restore link')).toHaveValue(/\/restore#./)
  await page.getByRole('button', { name: 'I saved it, go on' }).click()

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

  // Today asks for what fits the day.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Run 3 km, slowly, Run a 10K' })).toBeVisible()
  await page.getByRole('button', { name: 'Low', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Walk for 10 minutes, Run a 10K' })).toBeVisible()
  await page.getByRole('button', { name: 'Medium', exact: true }).click()
  // Something of one's own, next to the goal's step.
  await page.getByLabel('Add a to-do').fill('Buy running shoes')
  await page.getByRole('group', { name: 'For which goal?' }).getByRole('button', { name: 'Run a 10K' }).click()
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
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Streak' })).toContainText(/This week is safe|week/)

  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Am I closer?' }).click()
  await expect(page.getByRole('list', { name: 'Goals by priority' })).toContainText('Run a 10KKept going1 of')
  await expect(page.getByRole('region', { name: 'What you wrote' })).toContainText('It rained, and I went anyway')

  // A goal with a number.
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Add a goal' }).click()
  await page.getByRole('button', { name: 'Write my own goal' }).click()
  await page.getByLabel('What do you want?').fill('Save money')
  await page.getByRole('button', { name: /^Reach a number/ }).click()
  await page.getByLabel('How much?').fill('1.000')
  await page.getByRole('group', { name: 'Currency' }).getByRole('button', { name: 'USD' }).click()
  await page.getByLabel('I have now').fill('250')
  await page.getByRole('button', { name: 'Save goal' }).click()

  // An amount is typed on Today, or taken back.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('list', { name: 'To do today' })).toBeVisible()
  const week = page.getByRole('region', { name: 'This week' })
  await expect(week.getByRole('button', { name: /^Save money, / }).last()).toBeVisible() // the new goal has arrived
  const field = page.getByLabel('Amount in USD: Save money')
  if (await field.isHidden()) await week.getByRole('button', { name: /^Save money, / }).last().click() // it may be planned for another day
  await field.fill('12.50')
  await field.press('Enter')
  await expect(page.getByText('Added 12.50 USD')).toBeVisible()
  await expect(page.getByText('Save money, 262.50 USD of 1,000 USD')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Added 12.50 USD, Save money' }).click()
  await expect(page.getByText('Added 12.50 USD')).toBeHidden()
  await week.getByRole('checkbox', { name: /^Run a 10K, / }).last().click()
  await expect(page.getByText('Run a 10K, 1 step so far')).toBeHidden()
  await week.getByRole('checkbox', { name: /^Run a 10K, / }).last().click()
  await expect(page.getByText('Run a 10K, 1 step so far')).toBeVisible()

  // A goal with steps: every date can be changed, and a step moves to another day.
  await page.getByRole('button', { name: 'Goals', exact: true }).click()
  await page.getByRole('button', { name: 'Add a goal' }).click()
  await page.getByRole('button', { name: 'Write my own goal' }).click()
  await page.getByLabel('What do you want?').fill('Get a passport')
  await page.getByRole('button', { name: /^Finish it step by step/ }).click()
  for (const [i, step] of ['Collect the documents', 'Book an appointment'].entries()) await page.getByLabel(`Step ${i + 1}`, { exact: true }).fill(step)
  await page.getByRole('button', { name: /^Book an appointment: / }).click()
  const year = new Date().getFullYear() + 1
  await page.getByRole('button', { name: String(year), exact: true }).click()
  while (!(await page.getByText(`February ${year}`, { exact: true }).isVisible())) await page.getByRole('button', { name: (await page.getByText(`January ${year}`, { exact: true }).isVisible()) ? 'Next month' : 'Previous month' }).click()
  await page.getByRole('button', { name: `14 February ${year}` }).click()
  await expect(page.getByRole('button', { name: /^Book an appointment: 14 Feb.*chosen by you/ })).toBeVisible()
  await page.getByRole('button', { name: 'Save goal' }).click()
  await page.getByRole('button', { name: /^Get a passport/ }).click()
  await expect(page.getByRole('button', { name: /^Book an appointment: 14 Feb.*chosen by you/ })).toBeVisible()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Move: Get a passport' }).click()
  await page.getByRole('group', { name: 'Move Get a passport to' }).getByRole('button', { name: 'Tomorrow' }).click()
  await expect(page.getByText(/^Get a passport: moved to/)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Collect the documents, Get a passport' })).toBeHidden()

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
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]) // a test always runs in a private window

  // Without a connection the board still opens, photo included.
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('app')).keys()).length)).toBeGreaterThan(2)
  await page.context().setOffline(true)
  await page.goto('/#today')
  await page.reload()
  await expect(page.getByText('No connection.')).toBeVisible()
  await expect(page.getByText('Run a 10K, 1 step so far')).toBeVisible()
  await expect.poll(() => page.locator('.todos img[src^="/api/goals/"]').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080)
  await page.getByRole('checkbox', { name: 'Run 3 km, slowly, Run a 10K' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your connection')
  await page.context().setOffline(false)
  await expect(page.getByText('No connection.')).toBeHidden({ timeout: 15_000 })
})

test('three goals from ideas, a picture to share, in Indonesian, and leaving', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  await page.goto('/')
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click()
  await page.getByRole('button', { name: 'Mulai papanku' }).click()
  // From here to a plan with one goal of each kind is meant to take about a minute, so it may only ask for a few taps.
  for (const name of ['Dana darurat', 'Olahraga rutin', 'Liburan impian']) await page.getByRole('button', { name }).click()
  await page.getByRole('button', { name: 'Lanjut dengan 3 tujuan' }).click()
  await page.getByRole('button', { name: '500.000 IDR', exact: true }).click()
  await page.getByRole('button', { name: 'Tujuan berikutnya' }).click()
  await page.getByRole('button', { name: '2', exact: true }).click()
  await page.getByRole('button', { name: 'Tujuan berikutnya' }).click()
  await page.getByRole('button', { name: 'Lewati', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Ini rencanamu' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tujuan' }).nth(1)).toHaveValue('Olahraga 2x seminggu')
  await page.getByRole('button', { name: 'Mulai dengan rencana ini' }).click()
  const link = await page.getByLabel('Link pemulihanmu').inputValue()
  await page.getByRole('button', { name: 'Sudah kusimpan, lanjut' }).click()
  await expect(page.getByRole('region', { name: 'Vision board' })).toContainText('Aku bergerak, dan aku merasakannya.')

  // The picture is drawn for real, and taking a goal off changes it.
  await page.getByRole('button', { name: 'Bagikan' }).click()
  const poster = page.getByRole('img', { name: 'Papanmu jadi gambar' })
  await expect(poster).toBeVisible()
  expect(await poster.evaluate(async (img: HTMLImageElement) => { await img.decode(); return img.naturalHeight })).toBeGreaterThan(1000)
  const before = await poster.getAttribute('src')
  await page.getByRole('button', { name: 'Aku bergerak, dan aku merasakannya.' }).click()
  await page.getByRole('button', { name: 'Sembunyikan tujuan ini' }).click()
  await expect(poster).not.toHaveAttribute('src', before!)
  await expect(page.getByRole('button', { name: 'Tampilkan lagi: Olahraga 2x seminggu' })).toBeVisible()
  await page.getByRole('button', { name: 'Laptop' }).click()
  // Made for the screen of this device when it is a laptop, and for a common one otherwise
  const high = await page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 1200 : Math.round((1920 * Math.min(screen.width, screen.height)) / Math.max(screen.width, screen.height))))
  await expect.poll(() => poster.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1920, high])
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
  await page.getByLabel('Sudah punya papan? Tempel link pemulihannya').fill(link)
  await page.getByRole('button', { name: 'Buka papanku' }).click()
  await expect(page.getByRole('alert')).toHaveText('Link atau sesi ini sudah tidak berlaku.')
  expect(problems).toEqual([])
})

import { expect, test } from '@playwright/test'

const code = process.env.INVITE_CODE ?? ''

test('a goal from setup to another phone', async ({ page, browser }) => {
  test.skip(!code, 'set INVITE_CODE to the code that `make try` printed')
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))

  await page.goto('/')
  await page.getByLabel('Invite code').fill(code)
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
  await page.getByLabel('Photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Goal', { exact: true }).fill('Run a 10K')
  await page.getByLabel('Why it matters').fill('To feel strong')
  await page.getByLabel('Low').fill('Walk for 10 minutes')
  await page.getByLabel('Medium').fill('Run 3 km')
  await page.getByLabel('Full').fill('Run 6 km')
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) await page.getByRole('button', { name: day }).click()
  await page.getByRole('button', { name: 'Save goal' }).click()

  await expect(page.getByRole('heading', { name: 'Run 3 km' })).toBeVisible()
  await page.getByText('Low', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Walk for 10 minutes' })).toBeVisible()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByText('1 step so far')).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Make a restore link' }).click()
  const link = await page.getByLabel('Your restore link').inputValue()

  const other = await browser.newContext()
  const phone = await other.newPage()
  await phone.goto(link)
  await phone.getByRole('button', { name: 'Open my board here' }).click()
  await phone.getByRole('button', { name: 'Board' }).click()
  await expect(phone.getByRole('listitem')).toContainText('Run a 10K1 step')
  expect(phone.url()).not.toContain('#')
  const photo = await phone.getByRole('listitem').locator('img').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  })
  expect(photo).toEqual([1080, 720])
  await other.close()
  expect(problems).toEqual([])
})

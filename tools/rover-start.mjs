// Real first purchase in a new test browser. No storage seeding or lab hook
// is needed, so the same path works on a production build in local preview.
import assert from 'node:assert/strict'

export async function firstDrive(page, kind = 'courier') {
  const button = action => page.locator('[data-act="' + action + '"]:visible').first()
  await page.locator('.welcome, .race-now, .rover-welcome').first().waitFor()
  if (await page.locator('.welcome').count()) await button('name-skip').click()
  if (await page.locator('.race-now').count()) return
  const buy = button('kind-buy')
  await buy.waitFor()
  if (kind !== 'courier') await button('kind-pick:' + kind).click()
  await buy.click()
  await page.locator('.race-now').waitFor()
  assert.equal(await page.locator('.top .wallet .money').textContent(), '60')
}

import assert from 'node:assert/strict'
import { statSync } from 'node:fs'

export async function deep({ page, el, tap, match, wait, shot, layout, touch }) {
  const check = () =>
    layout(['#filmMeter', '#contact', '#findings', '#strobe', '#shoot', '#contactsheet'])
  const shutter = async () => {
    await el('#shoot:enabled').waitFor()
    await tap('#shoot')
  }
  async function frame(index) {
    const labels = [/Moon|Луна/, /Coral|Коралл/, /Phantom|Фантом/]
    for (let i = 0; i < 100; i++) {
      const readout = await el('.exposure span').innerText()
      if (labels[index].test(readout) && (await el('.exposure.sharp').count())) return
      if (await el('#sighting').isVisible()) await tap('#sighting')
      await page.waitForTimeout(95)
    }
    throw Error('Could not frame subject ' + index)
  }
  await check()
  const canvas = await el('#canvas').boundingBox()
  assert.equal(
    await page.evaluate(
      ({ x, y, width, height }) => document.elementFromPoint(x + width / 2, y + height / 2)?.id,
      canvas,
    ),
    'canvas',
  )
  await frame(0)
  await shutter()
  await el('#subject0:enabled').waitFor()
  await frame(1)
  await shutter()
  await el('#subject1:enabled').waitFor()
  await shot('coral')
  await tap('#lamp')
  await frame(2)
  await shutter()
  await el('#subject2:enabled').waitFor()
  await shot('night')
  if (!touch) {
    const b = await el('#strobe').boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(810)
    await page.mouse.up()
    assert.ok(await el('#shoot').isDisabled())
    await shot('scatter')
    await el('#strobe:enabled').waitFor({ timeout: 11000 })
    await frame(2)
  }
  for (let i = 0; i < 8 && (await el('#sighting').isVisible()); i++) await tap('#sighting')
  await page.waitForTimeout(1400)
  await tap('#strobe')
  await wait('.exposure span', /Wave ×|Волна ×/)
  await shot('wave')
  await shutter()
  await el('#subject3:enabled').waitFor()
  await match('.deepGuide', /Expedition complete|Экспедиция завершена/)
  await check()
  await shot('collected')
  const [file] = await Promise.all([page.waitForEvent('download'), tap('#contactsheet')])
  const bytes = statSync(await file.path()).size
  assert.ok(bytes > 50000)
  return {
    species: 3,
    event: await el('#subject3 b').innerText(),
    albumBytes: bytes,
    scatter: !touch,
  }
}

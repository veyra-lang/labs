// Device-level mouse and touch curves for local browser fixtures. WebKit
// exposes single taps through Playwright, so those tours use the game's
// visible point-by-point controls instead of synthesising DOM events.
export async function stroke({ page, touch, engine }, points) {
  if (touch && engine === 'chromium') {
    const session = await page.context().newCDPSession(page)
    try {
      for (const [i, [x, y]] of points.entries()) {
        await session.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x, y, id: 1 }],
        })
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } finally {
      await session.detach()
    }
  } else if (!touch) {
    for (const [i, [x, y]] of points.entries()) {
      await page.mouse.move(x, y)
      if (!i) await page.mouse.down()
    }
    await page.mouse.up()
  } else throw Error('This engine needs the visible tap controls')
}

/** Share the reward rail, including its offsets for touch, weather and survival. */
export function latency(ui, label) {
  let rail = ui.querySelector('.pack-hud .nuts')
  if (!rail) {
    rail = document.createElement('div')
    rail.className = 'nuts'
    label.after(rail)
  }
  const meter = document.createElement('div')
  meter.className = 'ping-meter'
  meter.innerHTML = '<svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true"><path d="M1 15v-3h3v3z"/><path d="M5.5 15V9h3v6z"/><path d="M10 15V5h3v10z"/><path d="M14.5 15V1h3v14z"/></svg><span>Ping</span><b hidden></b>'
  const stall = meter.lastElementChild
  const title = meter.querySelector('span')
  meter.insertBefore(label,stall)
  rail.prepend(meter)
  let previous = ''
  return net => {
    const alert = net?.status === 'reconnecting' || net?.status === 'loading'
    const gap = !alert && net?.noUpdate
    const ms = net?.rtt ?? 0
    const level = alert ? 'waiting' : gap || ms >= 300 ? 'bad' : ms >= 150 ? 'weak' : ms >= 90 ? 'fair' : 'good'
    const next = level + (gap || '') + (ms ? 'ping' : '')
    if(previous===next)return
    previous=next
    meter.dataset.signal = level
    meter.hidden = !alert && !ms && !gap
    label.hidden = !!gap
    stall.hidden = !gap
    title.hidden = alert || !!gap
    if(gap)stall.textContent = 'No updates · ' + (gap / 10).toFixed(1) + ' s'
  }
}

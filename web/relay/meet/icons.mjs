const lines = {
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  silent:
    'M9 5a3 3 0 0 1 6 0v5M9 10v1a3 3 0 0 0 4 3M5 10v1a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.4 2M12 18v4m-3 0h6M3 3l18 18',
  camera: 'M5 5h8q3 0 3 3v8q0 3-3 3H5q-3 0-3-3V8q0-3 3-3Zm11 5 6-4v12l-6-4',
  cameraOff: 'M2 3l19 18M8 5h5q3 0 3 3v4m0-2 6-4v12l-3-2M3 6Q2 7 2 9v7q0 3 3 3h8q2 0 2.8-1.6',
  picture:
    'M5 3h14q3 0 3 3v12q0 3-3 3H5q-3 0-3-3V6q0-3 3-3ZM2 17l6-6 5 5 3-3 6 6M16 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z',
  screen: 'M8 18H5q-3 0-3-3V6q0-3 3-3h14q3 0 3 3v9q0 3-3 3h-3M12 21V9m-4 4 4-4 4 4',
  hand: 'M6 12V6a1.6 1.6 0 0 1 3.2 0v4.5-7a1.6 1.6 0 0 1 3.2 0v7-6a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0V15a7 7 0 0 1-7 7c-3 0-5-2-6.5-4L2 12.5c-1-2 1.5-3.5 3-1.4l2.5 3',
  people:
    'M9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8Zm-7 17a7 6 0 0 1 14 0M16 4a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6',
  chat: 'M6 3h12q4 0 4 4v7q0 4-4 4h-7l-6 4v-4q-3 0-3-4V7q0-4 4-4Zm1 6h10M7 13h7',
  leave: 'M3 16q-2-3 0-5 3-3 9-3t9 3q2 2 0 5l-4-1q-1-1-1-3a12 12 0 0 0-8 0q0 2-1 3Z',
  add: 'M12 4v16M4 12h16',
  invite: 'M9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8Zm-7 17a7 6 0 0 1 14 0M19 7v7m-3.5-3.5h7',
  check: 'M4 12l5 5L20 6',
  close: 'M5 5l14 14M19 5 5 19',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  send: 'M3 3l19 9-19 9 2-9Zm2 9h11',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V7a5 5 0 0 1 10 0v3M12 14v3',
  unlock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V7a5 5 0 0 1 10 0M12 14v3',
  copy: 'M9 8h10q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V10q0-2 2-2Zm7-4q0-2-2-2H5q-2 0-2 2v11q0 2 1 2',
  link: 'M8 10l-3 3a4.5 4.5 0 0 0 6 6l3-3M10 8l3-3a4.5 4.5 0 0 1 6 6l-3 3M8 16l8-8',
  pin: 'M8 3h8l-1 7 4 4H5l4-4ZM12 14v7',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  audio: 'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  retry: 'M20 6v5h-5m5 0a8 8 0 1 0-1.8 6',
}
export function icon(name) {
  return (
    '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="' +
    lines[name] +
    '"/></svg>'
  )
}
export function decorate() {
  for (const node of document.querySelectorAll('[data-icon]'))
    node.innerHTML = icon(node.dataset.icon)
}

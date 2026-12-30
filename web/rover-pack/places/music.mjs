// Places in the game for the music that follows the race: [name, before, after].
export const places = [
  [
    'the music starts with the sound of the game',
    'e.mute(!1),n.state!=="running"&&await n.resume()',
    'e.mute(!1),RP.music.wake(n),n.state!=="running"&&await n.resume()',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''

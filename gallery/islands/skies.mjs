// Medals, weather and gear of the Falling isles. An endless run counts cleared
// skies. The daily flight counts points. The flyers in flyers.mjs set the marks.

export const skyMarks = [3, 7, 12]
export const dailySkies = 3
export const weathers = [
  ['Clear sky', 'Ride the wind columns from island to island.'],
  ['Crosswind', 'The air pushes to one side. Aim against it.'],
  ['Rising clouds', 'The cloud floor climbs. Low islands drown first.'],
  ['Thunder', 'A bright ring marks the next bolt. Move out of it.'],
  ['Night winds', 'The columns breathe. Wait for the next gust.'],
]
export const outfits = [
  ['M3 12c5-9 13-9 18 0-6-2-12-2-18 0zM12 6v13', 'Long sail', 'A full wind lasts longer.'],
  ['M3 8h11a3 3 0 1 0-3-3M3 12h16M3 16h9a3 3 0 1 1-3 3', 'Swift cloth', 'Glide a fifth faster.'],
  [
    'M12 21V11M12 11c-5 0-7-3-7-7 5 0 7 3 7 7zM12 13c4 0 6-2 6-6-4 0-6 2-6 6z',
    'Seed call',
    'Seeds come to you from farther away.',
  ],
  [
    'M12 3l7 7-7 7-7-7zM12 17c0 3 3 2 3 5M5 10h14M12 3v14',
    'Spare kite',
    'One more fall is forgiven.',
  ],
  [
    'M3 7h18v4H3zM3 13h18v4H3zM8 7v4M15 13v4',
    'Deck crate',
    'Carry fourteen more planks into every sky.',
  ],
  [
    'M9 18V6l10-2v11M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0zM19 15a3 2 0 1 1-6 0 3 2 0 0 1 6 0z',
    'Long song',
    'The seed chain holds three seconds longer.',
  ],
  [
    'M12 3l2.5 6 6.500.5-5 4.300 1.600 6.200L12 16.500 6.400 20 8 13.800 3 9.500 9.500 9z',
    'Gold eye',
    'Golden seeds are worth twenty more.',
  ],
  [
    'M12 3v9M12 12c-4 0-6 3-7 9M12 12c4 0 6 3 7 9M12 12v9M5 6h14',
    'Old roots',
    'Cracked islands hold two seconds longer.',
  ],
  [
    'M12 13V4M8 8l4-4 4 4M6 17c3-2 9-2 12 0M4 21c5-3 11-3 16 0',
    'Second jump',
    'Press Space once more in the air.',
  ],
]
// The daily flight opens on the third sky and lasts three.
export const dailyFrom = 3
export const dailyMarks = [700, 1400, 2000]

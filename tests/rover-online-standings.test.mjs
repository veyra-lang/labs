import assert from 'node:assert/strict'
import test from 'node:test'
import { COURSE_COUNT, regionOf } from '../web/rover-pack/course/catalog.mjs'
import {
  PLACED,
  among,
  leaderGap,
  rankingPage,
  rankingsView,
  standing,
  standingLine,
} from '../web/rover-pack/tables.mjs'

const host = {
  list: Array.from({ length: COURSE_COUNT }, (_, id) => ({
    id,
    name: 'Circuit ' + id,
    region: regionOf(id),
  })),
  islands: Array.from({ length: 8 }, (_, k) => 'Area ' + k),
  time: n => n.toFixed(3),
  icon: () => '<svg></svg>',
  profile: () => ({ track: 2 }),
}
const view = rankingsView(
  host,
  { kindName: k => k },
  { photo: i => '<img alt="" data-photo="' + i + '">' },
)
const alice = {
  rank: 1,
  tag: 'AL2CE',
  name: 'Alice',
  division: 'Gold',
  rating: 1204,
  races: 12,
  wins: 5,
  skin: 2,
}
const bob = {
  rank: 2,
  tag: 'BB329',
  name: 'Bob',
  division: 'Silver',
  rating: 1113,
  races: 8,
  wins: 3,
  skin: 4,
}
const me = {
  rank: 54,
  tag: 'ME222',
  name: 'My driver',
  division: null,
  rating: 1244,
  races: 3,
  wins: 2,
}

test('ranked hero, all rows and a compact current driver use the actual server order and avatars', () => {
  assert.equal(PLACED, 5)
  const html = view.board({ rows: [alice, bob], me, total: 80 })
  assert.match(html, /World leader/)
  assert.match(html, /1,204/)
  assert.match(html, /5 wins · 12 races/)
  assert.doesNotMatch(html, /rk-gap|<span>Gap<|−91/)
  assert.match(html, /Placement · 3\/5/)
  assert.match(html, /You · #54/)
  assert.match(html, /data-act="table-near:near"/)
  for (const player of [alice, bob, me]) {
    assert.ok(html.includes('data-act="card:' + player.tag + '"'))
    assert.ok(html.includes('data-pilot="' + player.tag + '"'))
  }
  assert.equal(leaderGap(me, alice, false), '—')
  assert.ok(among([bob, alice], me).me.rank === 3)
  assert.equal(standing({ me: { ...me, rank: 3 }, rows: [bob] }, 'rating').next, null)
  assert.match(
    standingLine('World', standing({ me: bob, rows: [alice, bob] }, 'rating'), String),
    /data-pilot="AL2CE"/,
  )
})

test('next, previous and near-me views retain absolute places and compare to first globally', () => {
  const row = rank => ({ ...bob, rank })
  const read = (begin, n) =>
    rankingPage({ rows: Array.from({ length: n }, (_, k) => row(begin + k)), me, total: 76 })
  assert.deepEqual(read(1, 20), { first: 1, last: 20, previous: null, next: 20, hasMe: false })
  assert.deepEqual(read(21, 20), { first: 21, last: 40, previous: 0, next: 40, hasMe: false })
  assert.deepEqual(read(48, 13), { first: 48, last: 60, previous: 27, next: 60, hasMe: true })
  assert.deepEqual(read(61, 16), { first: 61, last: 76, previous: 40, next: null, hasMe: false })
  const html = view.board({ rows: [row(21)], leader: alice, total: 22 })
  assert.match(html, /data-rank="21"/)
  assert.match(html, /1,113/)
  assert.doesNotMatch(html, /rk-gap|<span>Gap<|−91/)
  assert.match(html, /data-act="table-page:0"/)
})

test('the daily leaderboard offers real ghosts only and never a chase button for oneself', () => {
  const day = { track: 53, name: 'One lap' }
  const first = { ...alice, time: 42.198, ghost: 114, kind: 'pebble' }
  const own = { ...bob, time: 42.769, ghost: 119, mine: true, kind: 'pip' }
  const html = view.board(
    { rows: [first, own, { ...me, rank: 3, time: 43.12 }], me: own, total: 3, live: 11 },
    { day },
  )
  assert.match(html, /11 live/)
  assert.match(html, /data-act="table-chase:1"/)
  assert.doesNotMatch(html, /data-act="table-chase:[23]"/)
  assert.match(html, /\+0.571/)
  assert.match(html, /data-next-day/)
  assert.match(html, /data-act="daily"/)
  assert.match(html, /data-photo="53"/)
  assert.equal(leaderGap({ ...own, time: first.time }, first, true), 'Tied')
})

test('circuit records cover every region, route to the correct person and survive a changing records cache', () => {
  const got = {
    rows: [{ ...alice, track: 70, time: 125.007, drivers: 8 }],
    mine: [
      [70, 2, 125.12],
      [68, 3, 141.23],
    ],
  }
  const html = view.records(got)
  assert.equal(html.match(/data-act="table-track:/g).length, COURSE_COUNT)
  assert.equal(html.match(/data-rank-region=/g).length, 8)
  assert.match(html, /data-act="card:AL2CE"/)
  assert.match(html, /data-pilot="AL2CE"/)
  assert.match(html, /\+0.113/)
  const pass = view.records(got, { span: 'week', region: 7 })
  assert.equal(pass.match(/data-act="table-track:/g).length, 10)
  assert.match(pass, /data-act="table-track:70"/)
  assert.doesNotMatch(pass, /data-act="table-track:50"/)
  assert.match(pass, /data-act="table-span:week" aria-pressed="true"/)
})

test('friend invitations, presence and public-room joins are separate, escaped actions', () => {
  const html = view.people(
    {
      friends: [
        { ...alice, online: false },
        { ...bob, online: true, room: { code: 'ABC22', track: 14 } },
      ],
      received: [{ tag: 'FIX22', name: 'A < B' }],
    },
    { me },
  )
  assert.match(html, /Open room · Circuit 14/)
  assert.match(html, /data-act="join-room:ABC22"/)
  assert.match(html, /data-act="friend-back:FIX22"/)
  assert.match(html, /data-pilot="FIX22"/)
  assert.ok(html.indexOf('card:BB329') < html.indexOf('card:AL2CE'))
  assert.doesNotMatch(html, /A < B/)
  assert.match(html, /A &#60; B/)
})
test('a new board makes no claims about drivers or records before anyone finishes', () => {
  const blank = { rows: [], me: null, total: 0 }
  const ranked = view.board(blank)
  assert.match(ranked, /0\/5 ranked races/)
  assert.doesNotMatch(ranked, /World leader|data-act="card:/)
  const board = view.board(blank, { day: { track: 2, name: 'One lap' } })
  assert.match(board, /Set the first time/)
  assert.doesNotMatch(board, /table-chase:/)
})

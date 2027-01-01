// The page. `veyra:game` is game.json with rules.vey compiled to
// WebAssembly. startGame runs the loop: read the controls, step the rules
// at a fixed rate, call the view to draw.
import game from 'veyra:game'
import { startGame } from '@veyra-lang/engine/app'
import { createView } from './view.mjs'

startGame(game, { view: createView })

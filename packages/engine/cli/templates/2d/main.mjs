// The page. `veyra:game` is game.json with rules.vey compiled to
// WebAssembly. startGame runs the loop: read the controls, step the rules
// at a fixed rate, draw. The shapes come from "graphics" in game.json.
import game from 'veyra:game'
import { startGame } from '@veyra-lang/engine/app'

startGame(game)

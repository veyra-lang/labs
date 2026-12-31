# Fizz Riot

Play a match in [the warehouse](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=4&mode=7&play=1) or [the evening yard](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=5&mode=7&play=1). Reach the soda machine. Hold E to start it or stop the other team. Release the fire button while interacting. The yard has three red shipping containers outside the loading door. Inside, a stairway leads to the security desk. Crouch with C to explore the duct. On a touch screen use the movement control on the left and drag on the right to look around.

## Change a rule once

The [match rules](https://github.com/veyra-lang/labs/blob/main/web/arcade/modes.vey) advance 60 times a second. Find `pressureRules`. It takes 120 consecutive ticks to turn the fountain on and 150 to shut it off. Define a pair of constants for those thresholds. Change both the cap and the comparison in each direction. Try the same recorded inputs against the original and your edit. A player who lets go just before the threshold should make progress decay.

The [room host](https://github.com/veyra-lang/labs/blob/main/web/arcade/server.mjs) and the browser load the same WebAssembly game. The host accepts a command with a sequence number, movement, aim, action buttons and the selected blaster. The [movement code](https://github.com/veyra-lang/labs/blob/main/web/arcade/move.vey) checks those values. Only the simulation can decide where a player is and whether a shot landed.

## Make a walkable level

A roof and the corridor below it share two coordinates. A height map would only keep the top surface. Fizz Riot stores a series of openings for each column. [The level builder](https://github.com/veyra-lang/labs/blob/main/tools/arena-map/layout.vey) subtracts a platform from an opening and keeps the remaining space above and below it. The player, the route planner and a ray from the camera can all ask about the same column.

This runnable example checks whether the player fits into the opening at their current height. A player standing on the lowest floor can enter the duct by crouching. A player above it can stand upright.

```veyra
buffer floorY = [0.0, 1.2]
buffer roofY = [1.0, 4.0]

pub fn fits(feet: real, height: real) -> bool {
    for i in 0..floorY.len {
        if feet >= floorY[i] && feet + height <= roofY[i] {
            return true
        }
    }
    return false
}

pub fn main() -> bool = fits(0.0, 0.85) && !fits(0.0, 1.75)

test "a character can stand on top" {
    assert fits(1.2, 1.75)
}
```

Open the [Dusk level source](https://github.com/veyra-lang/labs/blob/main/tools/arena-map/dusk.vey). `freight(.4, .0, -12.0, RED, 3)` places a three-high stack. Change the last argument to two. The material and clearance grid rebuild from the same command. Open the [texture program](https://github.com/veyra-lang/labs/blob/main/web/goldsrc/tiles.vey) to paint the containers. The [geometry notes](https://github.com/veyra-lang/labs/blob/main/web/goldsrc/README.md) describe the two layouts and their source material.

## Run a room

From a [Labs checkout](https://github.com/veyra-lang/labs), run the following in a terminal.

```sh
npm ci --ignore-scripts
node tools/arena-map/pack.mjs dusk
node tools/arena-map/art.mjs
node --input-type=module -e "import {buildArcade} from './web/arcade/build.mjs'; await buildArcade()"
node web/arcade/server.mjs
```

Open the printed address in two browser profiles. Create a room in one profile and use its code to join from the other. The default server listens on the local computer. Static hosting supports bot matches and same-browser play. Other devices need a reachable host. Use a protected connection and trusted participants for a remote game. The preview has no persistent account or public matchmaking service.

Run `node tools/arcade-sim.mjs 710` to exercise each combination of six maps and eight modes. [Read the simulation check](https://github.com/veyra-lang/labs/blob/main/tools/arcade-sim.mjs) before changing spawn positions, stairs or objectives. A successful bot match checks the outcome under one set of inputs. Test the route yourself, too.

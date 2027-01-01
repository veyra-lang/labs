# Race a delivery rover

[Play Rover Rally](https://veyra-lang.github.io/veyra/games/rover-rally/). The page and the race server share a compiled Veyra simulation. Start with a solo run and follow the wheels from the contact values to the car's motion.

## Drive the first turn

Choose a rover in the garage and start a test drive. Take the first corner twice, once with the throttle held and once after slowing down on approach. Watch how far the rover travels sideways before the tires regain their grip.

## Read the road

The [road rules](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/sim/road.vey) describe the surface. The [wheel rules](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/sim/wheels.vey) use the contact values at each wheel. Here is a smaller exercise with one left and one right value per axle.

```veyra
buffer grip = [1.0, 0.4, 1.0, 0.4, 1.0, 0.4]

pub fn sideGrip(side: int) -> real {
    var total = 0.0
    for axle in 0..3 {
        total += grip[axle * 2 + side]
    }
    return total / 3.0
}

pub fn main() -> real = sideGrip(0) - sideGrip(1)
```

The left wheels have an average grip of 1.0 and the right wheels average 0.4. Running `main` returns about 0.6. Swap the values on every axle and the sign changes. Give both sides the same grip and the difference becomes zero.

## Paint the white shell

Open the garage and select a vehicle. Paint and fitted parts belong to that vehicle. Keep a second copy of the same model to compare two finishes. The [garage guide](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/README.md) explains which equipment each race mode accepts.

## Race a friend

Host a private room and share the invitation link or code with a friend. Choose a circuit, set the grid size and decide whether bots fill the remaining places. If a driver returns to the garage, their seat stays reserved and they need to mark themselves ready again.

## Follow one wheel through the code

Start with the [simulation step](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/sim/step.vey), then trace a wheel through the [driving rules](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/sim/drive.vey) and [host physics](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/physics.mjs). The [replay check](https://github.com/veyra-lang/labs/blob/main/validation/rover.mjs) compares snapshots from the shipped module and a new build. Matching snapshots alone cannot establish network compatibility. The client and server also check the simulation fingerprint.

## Run a private development room

In a Labs checkout, use a separate local data directory and start the [development server](https://github.com/veyra-lang/labs/blob/main/web/rover-server/README.md#start-it-on-your-own-machine).

```sh
cd web/rover-server
npm ci
npm start
```

Check `http://localhost:8080/health` from the same machine. Follow the [page build instructions](https://github.com/veyra-lang/labs/blob/main/web/rover-pack/README.md) to connect a local copy of the game to that server. Keep the published simulation and the server fingerprint together.

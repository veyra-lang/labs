import { studies } from '../../gallery/studies.mjs'
const edits = {
  bridge:
    'Edit the train load in gallery/bridge/puzzle.vey. Rebuild and compare the first joint to break. The contact solver lives in packages/engine/physics/physics.vey. Both npm test and npm run build regenerate sim.vey from those two sources.',
  play: 'Change one value in game/profile.vey. Rebuild, fly through the first gate, then try the original profile again.',
  islands:
    'In terrain, adjust the size of one island. Check flight clearance, then rebuild the same seed and verify that the crossing remains open.',
  rail: 'Change the departure interval. Try to avoid queues with the existing points and compare the number of late trains.',
  echo: 'Shorten the recording window. Try to preserve a solution that needs two overlapping actions.',
  runes: 'Adjust the particle budget and compare the number that can reach the target in one turn.',
  deep: 'Change the dark adaptation rate and take two photographs at the same depth.',
  silk: 'Adjust gravity. Test both a low release and a high release before and after the edit.',
  glass: 'Change a source delay. Use the pulse arrival times to check your new puzzle.',
  frost: 'Change one tower range. Confirm the preview and the first intercepted target agree.',
  cards: 'Change one action cost. Check that the displayed total equals the hand after an undo.',
  radio: 'Change a moving transmitter. Take two fixes and compare the predicted meeting point.',
  link: 'Add a field to Pulse and verify that a previously truncated packet remains rejected.',
  wind: 'Change the size of the obstacle. Keep the inflow fixed and compare the wake after the same number of steps.',
  loop: 'Pin the second transfer and test the planner. Compare the six wires at every tick with the VCD export.',
  rows: 'Adjust the initial range. Compare the selected IDs to the rows in a downloaded CSV.',
  ink: 'Change the stroke threshold. Confirm that the drawing and exported paths retain the same endpoints.',
  orbit: 'Reduce a core mass. Reset to the same seed and watch a marked group diverge.',
  routes:
    'Change a delivery deadline. Compare the completion time of the affected stop on both routes.',
  sound: 'Narrow the filter. Inspect a frequency away from the selected band before exporting.',
  stack: 'Shift a frame by a known distance and inspect the first row that cannot be aligned.',
  attention: 'Mask a value, then set the same value to zero. Compare the attention denominators.',
  draw: 'Edit a training shape. Correct one prediction and reopen the saved model in a fresh tab.',
  loom: 'Change one crossing on the left edge. Check that a long run wrapping from the right is still detected.',
  voice:
    'Adjust the rejection margin. Test a known movement and an unknown movement with the bundled clips.',
  islet:
    'Change the radius of a tunnel, then compare how many triangles the three extraction modes produce.',
  chess:
    'Add a position to the move generator tests. Verify both the legal moves and the reported reason for a pin.',
  maze: 'Change a corridor mutation rule. Collect all three tapes and check that the lift remains reachable.',
  coral:
    'Change a colour constant in the single-precision and double-precision paths. Rebuild the shader and compare both previews.',
  bulb: 'Change the shadow sampling distance and use the same camera preset to compare the surface.',
  parallax:
    'Adjust the depth threshold near a foreground edge. Move the camera sideways and inspect missing surfaces.',
  verse:
    'Change the learning rate in the controls. Restart with the same seed and compare loss on the held-out suffix.',
}
export const edit = id => edits[id]
export function readme(project, paths) {
  const { id, title, kind, entry, inputs } = project
  const [heading, design, alternative, experiment, limit] = studies[id] ?? []
  const root = kind === 'flight' ? 'game' : 'gallery/' + id
  const direct = kind === 'flight' ? 'main.mjs' : 'view.mjs'
  const where =
    project.kind === 'workshop'
      ? 'web/workshop/'
      : project.kind === 'relay'
        ? 'web/relay/'
        : root + '/'
  const gallery = project.exercise
  const body = gallery
    ? `
## First change

${edits[id]}
${
  id === 'link'
    ? `
This folder also builds The missing reply. Open the second link on the start page. Press Open a lost-input example and inspect input 4. Resend the missing command, then advance fifteen ticks. The movement program is in examples/prediction.vey and the timing controls are in web/network/player.mjs. See manual/network.md for a guided exercise.`
    : ''
}

## How the parts fit

| File | Role |
| --- | --- |
| ${id === 'bridge' ? 'gallery/bridge/puzzle.vey, packages/engine/physics/physics.vey' : inputs[0].join(', ')} | Veyra simulation and state |
| ${root}/${direct} | Draw the current state and translate input into simulation calls |
| ${kind === 'flight' ? 'game/index.html' : 'gallery/shell.html'} | Accessible controls, source view and dialogs |
| ${kind === 'flight' ? 'game/ui.css' : 'gallery/shell.css'} | Interface layout and responsive styles |
| exercise.mjs | The exact input sequence used in the test |
| project.json | Project metadata, check result and input files |
| project.mjs | Local build and verification entry |
| src/ | Compiler and runtime sources for this version |

## ${heading}

${project.operations === heading ? '' : project.operations + '\n'}

${design}

${alternative}

## Try this

${experiment}

## Check your edit

${project.exercise.operation}. The reference result is ${project.exercise.expected} ${project.exercise.unit}. The test also compares memory and state after running scalar and optimised builds. If you deliberately change the result, inspect it before updating the expected value in project.json.

## Limits

${limit}
`
    : kind === 'relay'
      ? `
## How the parts fit

The same project builds both pages. Open docs/meet/index.html for a meeting and docs/rpc/index.html to compare binary and JSON responses. For a real service, install the pinned packages, then run the following command.

    npm run server

Use the printed loopback address. See manual/relay.md for invitations, a second device, media permissions, the optional relay and limits on peer-to-peer connections. Edit the packet or room rules in packages/relay/kernels/. The server and browser use the same generated WebAssembly. Rebuild before restarting a local server. A static copy cannot accept WebSocket connections by itself.
`
      : `
## How the parts fit

The workshop includes all ten tools and the renderer example. Open manual/tools.md for a guided exercise in each one. The browser views are in web/workshop/. The numerical programs are in packages/tools/kernels/ and packages/react/kernels/. The matching JavaScript APIs are one directory above each set of kernels.

Try editing the calculation for one column. Run the tests and rebuild. Verify the values in the export, including an empty selection. The measurements in results/workshop.json refer to the original build.
`
  return `# ${title}

${project.description}

## Run the copy you downloaded

Use Node.js 22.18 or newer. From the extracted folder, run the following command. No packages need to be installed to serve the bundled output.

    npm start

Open the address printed by the server. The first page leads to ${entry}. To run directly on another port, use node tools/serve.mjs 4201.

## Work with a coding assistant

Read TASK.md for a small first change. To print a self-contained request with the current Veyra module, run the following command. Inspect the text locally before deciding what to share.

    npm run task
    npm run task -- --list
    npm run task -- --module 1 --goal "Add a test for the smallest valid input"

After editing, run the original checks and the tests in the modified module. The comparison also checks the public interface. Omit the module argument to check every entry.

    npm run review
    npm run review -- --module 1 --json

No network access or model account is required by the task and review commands. Commands run the compiler included with this project. A passing review covers the checks it reports. Test the actual controls and file downloads in the browser too.

## Edit and rebuild

Open ${where} in your editor. The project includes the Veyra compiler and versioned dependencies for the browser build. Start with the embedded tests and the original source.

    npm test
    npm install
    npm run build
    npm start

Changes to the source files take effect after a rebuild. Follow the original controls in the browser. The server serves only the docs/ folder on localhost.
${body}
## Source map

See FILES.txt for the authored files and resources. Compiled output is in docs/. Credits and the project licence are included.
`
}

export function agentFiles(meta) {
  const host =
    meta.kind === 'workshop'
      ? 'web/workshop/'
      : meta.kind === 'relay'
        ? 'web/relay/'
        : meta.kind === 'flight'
          ? 'game/'
          : 'gallery/' + meta.id + '/'
  const entries = meta.inputs
    .map(
      (files, i) =>
        '- Module ' +
        (i + 1) +
        ' uses ' +
        files.join(', ') +
        '. Its original program is in ' +
        meta.references[i] +
        '.',
    )
    .join('\n')
  const special =
    meta.id === 'bridge'
      ? 'Edit gallery/bridge/puzzle.vey for the puzzle or packages/engine/physics/physics.vey for the solver. The project script regenerates gallery/bridge/sim.vey. Apply changes to the authored files.'
      : meta.id === 'play'
        ? 'Flight rules and constants are split across four Veyra files. Keep each change in its corresponding file. A task may show these files concatenated.'
        : meta.id === 'link'
          ? 'The transport lab and flight correction example use independent modules. Choose module 2 to inspect the prediction example.'
          : meta.kind === 'workshop'
            ? 'The project includes ten utilities and the renderer example. List the modules and choose the one connected to your view.'
            : meta.kind === 'relay'
              ? 'The room and the request/reply protocol share a project. Check admission rules with two independent peers and the protocol with a fresh connection.'
              : 'Change the simulation and its tests in ' +
                meta.inputs[0].join(', ') +
                '. The browser controls live in ' +
                host +
                'view.mjs.'
  const outcome = meta.exercise
    ? meta.exercise.operation +
      '. The original result is ' +
      meta.exercise.expected +
      ' ' +
      meta.exercise.unit +
      '.'
    : 'Run the tests and verify one saved result or recorded exchange against its on-screen source.'
  const task = `# ${meta.title}

${meta.description}

## First change

${meta.firstChange}

## What to check

${outcome}

${special}

Open the local preview with npm start. Complete the interaction with a keyboard or mouse, then repeat with touch controls if possible. Reopen any exported file and check that it represents the selected input. State which inputs you actually checked.
`
  const agents = `# Working on ${meta.title}

Read README.md and TASK.md. The project includes its own local compiler. The task is to change the example, so keep unrelated runtime code intact.

${special}

${entries}

Use npm run task -- --list to locate a module. Run npm run review and npm test before and after the edit. After installing the pinned build dependencies, run npm run build, then npm start. The server prints a loopback URL.

Keep the reference copies as independent evidence when testing new behaviour. If an intentional change requires a different result, explain which expectation changed and compare both outputs. The browser scripts are under ${host}. Rebuild docs/ from source.

The task command prints source text locally. Review it before sharing anything. No credential is needed to run the included simulation or its tests.
`
  return { 'AGENTS.md': agents, 'TASK.md': task }
}

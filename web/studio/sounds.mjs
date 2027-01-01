import { effects, stageSounds, connectAudio } from '@veyra-lang/engine/audio'

// Each document revision owns a different clock. Reuse its audio graph
// across pauses and let clock disposal release it on undo or replacement.
export function studioAudio() {
  const tracks = new WeakMap()
  let track
  return {
    play(game, project) {
      if (!project.sounds) return
      if (!tracks.has(game)) tracks.set(game, connectAudio(game))
      track = tracks.get(game)
      void track.resume()
    },
    pause() {
      track?.pause()
    },
  }
}

export function soundFields(host, project, names, field, edit) {
  const settings = project.sounds
  const stage = project.format === 'veyra.scene.1'
  const choices = [['', 'Off'], ...effects.map(id => [id, id[0].toUpperCase() + id.slice(1)])]
  host.append(
    field(
      'sounds',
      'Playback',
      settings ? 'on' : 'off',
      value =>
        edit(p => {
          if (value === 'off') delete p.sounds
          else p.sounds = stage ? structuredClone(stageSounds) : { cues: {} }
        }),
      {
        choices: [
          ['off', 'Off'],
          ['on', 'On'],
        ],
      },
    ),
  )
  if (!settings) return
  for (const [key, label, max, step] of [
    ['volume', 'Volume', 1, 0.05],
    ['stereo', 'Stereo width', 1, 0.05],
    ['distance', stage ? 'Range · m' : 'Range · px', 65536, 0.01],
  ]) {
    host.append(
      field(
        'sound-' + key,
        label,
        settings[key],
        value =>
          edit(p => {
            p.sounds[key] = value
          }),
        { min: key === 'distance' ? 0.01 : 0, max, step },
      ),
    )
  }
  for (const [id, label] of names) {
    const cue = settings.cues[id]
    host.append(
      field(
        'sound-event-' + id,
        label,
        cue?.effect ?? cue ?? '',
        value =>
          edit(p => {
            if (!value) delete p.sounds.cues[id]
            else
              p.sounds.cues[id] =
                cue?.volume === undefined ? value : { effect: value, volume: cue.volume }
          }),
        { choices },
      ),
    )
  }
}

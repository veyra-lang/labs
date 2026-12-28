// The evidence harness times the stated kernels separately from the interactive
// experiments. Percentages in the Wind Works example are relative to A.
export const scienceNotes = {
  wind: {
    measure:
      'Initialise a 432 × 216 lattice with one disc, advance five steps, trace the field and read the density of cell 49,000. The paired experiment runs separately.',
    build: 'node tools/gallery.mjs wind',
    operations:
      'fluid sets the inlet and relaxation rate. protect reserves the measurement area. stroke charges new wall cells. advance moves nine populations per site. measure returns mean speed and records the peak.',
    pitch:
      'Shelter a patch of air with 640 wall cells. Test two designs in the same current and find out whether a lower average hides a stronger gust.',
    ru: 'Защити участок от ветра стенкой из 640 ячеек. Сравни два варианта в одном потоке и проверь, не скрывает ли низкая средняя скорость сильный порыв.',
    design:
      'Draw a rectangle and two arrangements of walls. Veyra keeps the target and a three-cell margin clear. Each design starts from the same inlet, viscosity, obstacle and initial disturbance. After 720 steps, twelve measurements cover every target cell at intervals of 30 steps. The CSV includes all observations.',
    alternative:
      'A live wake retains the history of the drawing. Restarting both runs isolates the wall design. Two workers can advance their own copies in parallel. On a browser without workers, the same comparison runs in short batches on the main thread.',
    experiment:
      'Press Compare A and B before drawing. The starter barrier spends 401 cells. Mean speed falls by 37.2% while the largest sampled speed rises by 11.2%. Copy B into A and try shortening the barrier. Move the protected zone to test whether that conclusion survives.',
    limit:
      'The two-dimensional lattice uses simulation units, periodic vertical edges and a prescribed inlet. The reported peak is the maximum over sampled cells and times. The model omits real terrain and atmospheric turbulence. Cells shows the actual grid beneath the interpolated colours.',
  },
  orbit: {
    measure:
      'Seed 131,072 tracers with radius 95, move the two cores and advance five 0.01-unit steps. Read the x position of star 1,212. The comparison tracks and renderer are outside the timed interval.',
    build: 'node tools/gallery.mjs orbit',
    operations:
      'centres moves the prescribed cores. step integrates every tracer. selectAt ranks visible stars under the pointer. fork copies their positions and velocities. follow advances an alternate path and records the 3D separation.',
    pitch:
      'Pick eight stars, remove the blue core and rewind. Follow the same stars from the same instant under two different gravitational fields.',
    ru: 'Выбери восемь звёзд и убери синее ядро. Перемотай время назад и сравни, как у тех же звёзд меняются траектории под действием двух разных полей тяготения.',
    design:
      'Veyra projects the stars into the current camera view and selects up to eight near a tap. Each has a second trajectory with the other core setting. Both start with the same position and velocity. Mint circles trace two cores. Pink diamonds trace one. The distance is the mean of the three-dimensional gaps between matching stars.',
    alternative:
      'Two complete galaxies would duplicate the full star field. Only eight additional tracers are needed here because the stars do not pull on each other. A test compares all six position and velocity components with a second full WebAssembly simulation under both settings.',
    experiment:
      'Let the two colours separate. Pause, choose Pick stars and tap the blue disc. Remove the blue core, then resume. Rewind to restore a snapshot including gravity, selected stars and trails. The CSV gives both paths, the clock and the distance for each star.',
    limit:
      'The two cores follow prescribed paths. Gravity is softened near each centre. Removing a core disables its attraction and glow while the blue stars keep their momentum. Nine snapshots and 181 sampled times bound the history. WebGPU can update the full field, while comparison tracks stay on WebAssembly and may accumulate rounding differences.',
  },
  stack: {
    measure:
      'Register and combine eight generated 720 × 405 exposures at noise 23. The benchmark returns root mean square colour error. It generates the textured reference and the eight inputs before timing.',
    build: 'node tools/gallery.mjs stack',
    operations:
      'synth adds grain, integer camera shifts and a moving balloon. register searches translations. detect compares local colour averages and rejects inconsistent donors. stack combines the remaining samples and scores the selected exposure.',
    pitch:
      'Keep one balloon sharp while eight night shots clean up the sky. Inspect the mask, pick another instant or combine your own local burst.',
    ru: 'Сохрани воздушный шар резким, пока восемь кадров очищают небо от шума. Проверь маску, выбери другой момент или загрузи свою серию снимков.',
    design:
      'The chosen frame defines the output coordinates, so it is available even at the edges. Veyra compares aligned 3 × 3 colour averages and records which exposures differ. When at least half disagree, the anchor is kept exactly. Elsewhere only matching exposures contribute. A short gap-filling pass protects thin details.',
    alternative:
      'A simple mean reduces grain but leaves a line of ghost balloons. Copying the anchor across the entire flight path leaves a noisy stripe. Rejecting individual frames can clean up parts of the sky the balloon has left. The overlay marks the pinned subject in pink and filtered regions in mint.',
    experiment:
      'Toggle Motion frozen and inspect the balloon in the magnifier. Select another thumbnail. The error now uses the clean version of that exposure, including its camera shift. Change Noise and Threshold without losing the selection. Export the processed image and a separate mask of the pinned area.',
    limit:
      'Local JPEG, PNG or WebP bursts are centre cropped to 720 × 405. Registration searches integer shifts up to eight pixels from the first frame. Parallax, camera rotation, changes in lighting and low contrast can fool the motion detector. Only the generated burst has a known error target.',
  },
}

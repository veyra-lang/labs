// The same compiled module handles the first placement and every edit.
// Only guide programs built with the torch API opt into this controller.
export function torchControls(vm, data) {
  const { arrays, exports: e } = vm
  const update = () => {
    data.cells.set(arrays.Pit_cells)
    data.torch = e.lit.value
      ? {
          at: [e.x.value, e.y.value, e.z.value],
          on: [e.Pit_hitX.value, e.Pit_hitY.value, e.Pit_hitZ.value],
          normal: [e.Pit_nx.value, e.Pit_ny.value, e.Pit_nz.value],
        }
      : null
  }
  update()
  return {
    mount: true,
    turn: 0,
    change(p, normal) {
      // Start a little way out from the selected face, in the adjacent
      // air cell. The compiled ray traversal chooses the actual hit.
      if (!p || data.materials[p.mat] === 'torch') vm.call('remove')
      else {
        const [nx, ny, nz] = normal
        if (data.torch?.at.every((n, i) => n === [p.x + nx, p.y + ny, p.z + nz][i])) return
        const result = vm.call(
          'place',
          p.x + 0.5 + nx * 0.8,
          p.y + 0.5 + ny * 0.8,
          p.z + 0.5 + nz * 0.8,
          -nx,
          -ny,
          -nz,
        )
        if (result < 0) return
      }
      update()
    },
  }
}

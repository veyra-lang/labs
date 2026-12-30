const validMember = k => Number.isSafeInteger(k) && k >= 0 && k < 16
export function restoreDesign(vm, id, draft, site = () => vm.exports.commission(id)) {
  const { exports: e } = vm
  if (site() === false) return false
  if (!draft) return true
  if (
    !Array.isArray(draft.parts) ||
    draft.parts.length > 32 ||
    !Number.isInteger(draft.signal) ||
    draft.signal < -1 ||
    draft.signal > e.window.value
  )
    return false
  if (e.paired.value ? !e.schedule(draft.signal) : draft.signal !== -1) return false
  for (const edge of draft.parts) {
    if (
      !Array.isArray(edge) ||
      edge.length !== 3 ||
      !validMember(edge[0]) ||
      !validMember(edge[1]) ||
      ![1, 2].includes(edge[2]) ||
      !e.add(...edge)
    )
      return false
  }
  return true
}

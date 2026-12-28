// The graph can run in a server, a browser or an isolated worker. The host
// assigns stable IDs. Veyra stores both adjacency lists and plans updates.
export class Graph {
  constructor(binary) {
    const module = binary instanceof WebAssembly.Module ? binary : new WebAssembly.Module(binary)
    this.vm = new WebAssembly.Instance(module).exports
    this.capacity = this.vm.capacity()
  }
  get size() {
    return this.vm.moduleCount.value
  }
  get edges() {
    return this.vm.linkCount.value
  }
  get free() {
    return this.vm.available()
  }
  id(n) {
    if (!Number.isInteger(n) || n < 1 || n > this.capacity)
      throw RangeError('Module ID outside the Veyra graph')
    return n
  }
  replace(id, dependencies, entry = false) {
    const deps = [...new Set(dependencies)]
    this.id(id)
    for (const dep of deps) this.id(dep)
    if (!this.vm.replace(id, entry ? 1 : 0, deps.length))
      throw RangeError('Veyra import graph capacity exceeded')
    for (const dep of deps)
      if (!this.vm.connect(id, dep)) throw Error('Could not link a Veyra import')
  }
  drop(id) {
    this.vm.drop(this.id(id))
  }
  accept(id, child = 0) {
    if (!this.vm.accept(this.id(id), child === 0 ? 0 : this.id(child)))
      throw Error('Accept a direct import or the module itself')
  }
  plan(changes, hot = true) {
    const vm = this.vm
    vm.begin()
    for (const id of changes) vm.mark(this.id(id))
    const result = vm.plan(hot ? 1 : 0)
    const affected = Array.from({ length: vm.dirtyCount.value }, (_, i) => vm.affected(i))
    const order = Array.from({ length: vm.sortedCount.value }, (_, i) => vm.ordered(i))
    const boundaries = Array.from({ length: vm.updateCount.value }, (_, i) => ({
      owner: vm.ownerAt(i),
      child: vm.childAt(i),
    }))
    return {
      affected,
      order,
      boundaries,
      reload: result >= 2,
      reason: result === 3 ? 'cycle' : result === 2 ? 'entry' : null,
    }
  }
}

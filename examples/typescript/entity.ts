class Inventory {
  #items = new Map<string, number>()
  add(key: string, count = 1) {
    this.#items.set(key, (this.#items.get(key) ?? 0) + count)
    return this
  }
  get total() {
    return [...this.#items.values()].reduce((a, b) => a + b, 0)
  }
}
export const total = new Inventory().add('oak', 3).add('iron').total

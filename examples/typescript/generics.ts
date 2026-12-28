function group<T, K extends string>(rows: T[], key: (r: T) => K) {
  const table = new Map<K, T[]>()
  for (const row of rows) {
    const id = key(row)
    const group = table.get(id) ?? []
    group.push(row)
    table.set(id, group)
  }
  return table
}
const packs = group(['stone', 'sand', 'coal'], name => name[0])
export const items = packs.get('s')?.length ?? 0

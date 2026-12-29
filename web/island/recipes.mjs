// The same source strings are shown in the guide and compiled into Cala Luma.
export const recipes = [
  {
    id: 'terrace',
    source: `pub fn terrace() {
    village()
    beginEdit()
    resizeHouse(0, 19, 15, 5, 5, 22, 6, 1, 0)
    resizeHouse(1, 26, 16, 5, 4, 17, 12, 3, 0)
    addHouse(20, 21, 4, 3, 2)
    commit()
    setSun(17.3)
}`,
  },
  {
    id: 'canal',
    source: `pub fn canal() {
    village()
    beginEdit()
    paintLine(15, 21, 31, 22, CANAL, 1)
    paintLine(31, 22, 30, 30, CANAL, 1)
    addBridge(24, 18, 24, 25)
    commit()
    setSun(14.1)
}`,
  },
  {
    id: 'garden',
    source: `pub fn garden() {
    village()
    beginEdit()
    removeHouse(1)
    paintLine(27, 16, 29, 21, FLOWERS, 2)
    stroke(27, 17, LIMON, 0)
    stroke(30, 19, LIMON, 0)
    stroke(28, 19, OLIVE, 0)
    commit()
    setSun(16.7)
}`,
  },
]
export const recipeSource = recipes.map(item => item.source).join('\n\n')

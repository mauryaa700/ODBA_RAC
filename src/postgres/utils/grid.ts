import type { GridConfig, Vec3 } from '../types'

/** World position of block `index` in an instanced buffer grid (levels × rows × cols). */
export function gridBlockPosition(grid: GridConfig, index: number): Vec3 {
  const { center, cols, rows, levels, pitch } = grid
  const perLevel = cols * rows
  const level = Math.floor(index / perLevel)
  const rem = index % perLevel
  const row = Math.floor(rem / cols)
  const col = rem % cols
  return [
    center[0] + (col - (cols - 1) / 2) * pitch,
    center[1] + (level - (levels - 1) / 2) * pitch,
    center[2] + (row - (rows - 1) / 2) * pitch,
  ]
}

export function gridBlockCount(grid: GridConfig): number {
  return grid.cols * grid.rows * grid.levels
}

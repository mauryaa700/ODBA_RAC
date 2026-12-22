import type { CameraTarget, GridConfig } from '../../../types'

/**
 * PostgreSQL scene layout. Top to bottom: client + postmaster + backend,
 * the server (shared memory + background processes), the OS page cache,
 * and PGDATA on disk.
 */
export const LAYER_Y = {
  client: 9,
  server: 2.5,
  oscache: -2.6,
  storage: -7,
} as const

/** Same colour families as the Oracle module, plus teal for the operating system. */
export const COLORS = {
  memory: '#4f9dff',
  memoryLight: '#8cc2ff',
  memoryDeep: '#2f6fd6',
  process: '#ff9a3c',
  processLight: '#ffc07a',
  processDeep: '#ff7a1a',
  file: '#35d07f',
  fileLight: '#7fe9ae',
  client: '#b07cff',
  clientLight: '#d2b3ff',
  container: '#9fb3d9',
  os: '#2dd4bf',
  osDeep: '#14b8a6',
} as const

/** shared_buffers: a grid of 8 KB buffers. The followed block (orders, block 7) is on the top level, front row. */
export const SHARED_BUFFERS: GridConfig = {
  stateKey: 'shared',
  center: [3.6, 3.95, -1.4],
  cols: 12,
  rows: 5,
  levels: 2,
  blockSize: 0.38,
  pitch: 0.48,
  targetBlock: 115,
}

/** The OS page cache sits directly under shared_buffers, so the same block can be seen twice (double buffering). */
export const OS_CACHE: GridConfig = {
  stateKey: 'oscache',
  center: [3.6, LAYER_Y.oscache, -1.4],
  cols: 12,
  rows: 5,
  levels: 2,
  blockSize: 0.38,
  pitch: 0.48,
  targetBlock: 115,
  baseColor: '#1f8f86',
  emissive: COLORS.osDeep,
}

export const DEFAULT_CAMERA: CameraTarget = {
  position: [9, 9.5, 30],
  lookAt: [2.6, 1.4, 0],
}

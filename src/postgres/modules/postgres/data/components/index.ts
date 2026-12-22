import type { Connection, OracleComponent } from '../../../../types'
import { clientComponents } from './client'
import { serverComponents } from './server'
import { storageComponents } from './storage'

/** Every component of the PostgreSQL scene. Add a part by adding an entry to one of these files. */
export const components: OracleComponent[] = [...clientComponents, ...serverComponents, ...storageComponents]

export const componentById: Record<string, OracleComponent> = Object.fromEntries(components.map((c) => [c.id, c]))

/** Lines between parts. `hiddenUntilUsed` lines only appear while a packet travels on them. */
export const connections: Connection[] = [
  { id: 'psql-postmaster', from: 'psql', to: 'postmaster' },
  { id: 'postmaster-backend', from: 'postmaster', to: 'backend' },
  { id: 'psql-backend', from: 'psql', to: 'backend', arc: 2.2, hiddenUntilUsed: true },
  { id: 'backend-hba', from: 'backend', to: 'hbaRules', arc: 0.4 },
  { id: 'postmaster-hbafile', from: 'postmaster', to: 'hbaFile', hiddenUntilUsed: true },
  { id: 'postmaster-conf', from: 'postmaster', to: 'confFiles', hiddenUntilUsed: true },
  { id: 'backend-workmem', from: 'backend', to: 'workMem', arc: 0.3, hiddenUntilUsed: true },
  { id: 'backend-shared', from: 'backend', to: 'sharedBuffers' },
  { id: 'backend-walbuf', from: 'backend', to: 'walBuffers' },
  { id: 'backend-xact', from: 'backend', to: 'xactBuffers', hiddenUntilUsed: true },
  { id: 'backend-lock', from: 'backend', to: 'lockTable', hiddenUntilUsed: true },
  { id: 'shared-os', from: 'sharedBuffers', to: 'osCache', arc: 0.4 },
  { id: 'io-os', from: 'ioWorkers', to: 'osCache', hiddenUntilUsed: true },
  { id: 'shared-io', from: 'sharedBuffers', to: 'ioWorkers', hiddenUntilUsed: true },
  { id: 'os-heap', from: 'osCache', to: 'relHeap', arc: 0.4 },
  { id: 'os-index', from: 'osCache', to: 'relIndex', arc: 0.4, hiddenUntilUsed: true },
  { id: 'bgwriter-shared', from: 'bgwriter', to: 'sharedBuffers' },
  { id: 'ckpt-shared', from: 'checkpointer', to: 'sharedBuffers' },
  { id: 'ckpt-global', from: 'checkpointer', to: 'globalDir', hiddenUntilUsed: true },
  { id: 'walbuf-walwriter', from: 'walBuffers', to: 'walwriter' },
  { id: 'walwriter-wal', from: 'walwriter', to: 'walFiles' },
  { id: 'archiver-wal', from: 'archiver', to: 'walFiles' },
  { id: 'archiver-dest', from: 'archiver', to: 'archiveDest' },
  { id: 'walsender-wal', from: 'walsender', to: 'walFiles' },
  { id: 'launcher-worker', from: 'autovacLauncher', to: 'autovacWorker' },
  { id: 'worker-shared', from: 'autovacWorker', to: 'sharedBuffers' },
  { id: 'xact-dir', from: 'xactBuffers', to: 'xactDir', hiddenUntilUsed: true },
  { id: 'walreceiver-startup', from: 'walreceiver', to: 'startupProc' },
  // Phase 2: lines that only show while a walkthrough uses them.
  { id: 'walsender-walreceiver', from: 'walsender', to: 'walreceiver', arc: 1.2, hiddenUntilUsed: true },
  { id: 'walbuf-walfiles', from: 'walBuffers', to: 'walFiles', hiddenUntilUsed: true },
  { id: 'backend-index', from: 'backend', to: 'relIndex', hiddenUntilUsed: true },
  { id: 'backend-fsm', from: 'backend', to: 'relFsm', hiddenUntilUsed: true },
  { id: 'shared-heap', from: 'sharedBuffers', to: 'relHeap', hiddenUntilUsed: true },
  { id: 'ckpt-walbuf', from: 'checkpointer', to: 'walBuffers', hiddenUntilUsed: true },
  { id: 'ckpt-walfiles', from: 'checkpointer', to: 'walFiles', hiddenUntilUsed: true },
  { id: 'postmaster-startup', from: 'postmaster', to: 'startupProc', hiddenUntilUsed: true },
  { id: 'startup-global', from: 'startupProc', to: 'globalDir', hiddenUntilUsed: true },
  { id: 'startup-walfiles', from: 'startupProc', to: 'walFiles', hiddenUntilUsed: true },
  { id: 'startup-shared', from: 'startupProc', to: 'sharedBuffers', hiddenUntilUsed: true },
  { id: 'worker-vm', from: 'autovacWorker', to: 'relVm', hiddenUntilUsed: true },
  { id: 'worker-index', from: 'autovacWorker', to: 'relIndex', hiddenUntilUsed: true },
  { id: 'worker-fsm', from: 'autovacWorker', to: 'relFsm', hiddenUntilUsed: true },
]

/** Component groups the walkthroughs hide and show together. */
export const SHARED = ['sharedBuffers', 'walBuffers', 'xactBuffers', 'lockTable']
export const BACKEND = ['backend', 'workMem', 'maintenanceWorkMem', 'tempBuffers']
/** Background processes a primary always runs (walsender only exists while a standby is connected). */
export const AUX = ['checkpointer', 'bgwriter', 'walwriter', 'autovacLauncher', 'autovacWorker', 'archiver', 'logicalLauncher', 'ioWorkers']
export const STANDBY = ['walsender', 'walreceiver', 'startupProc']

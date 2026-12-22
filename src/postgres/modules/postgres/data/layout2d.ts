import type { Layout2D } from '../../types'

/**
 * Flat layout for the 2D view (small screens, no WebGL). The 3D scene is too
 * wide to project directly, so the same components get their own positions here.
 * Units match the 3D scene (1 unit = 26 SVG px); x grows right, y grows up.
 *
 * Rows, top to bottom: client side, server (shared memory, then two rows of
 * background processes), OS page cache, PGDATA. The standby processes sit
 * outside the server box, as in 3D.
 */
export const LAYOUT_2D: Layout2D = {
  padTop: 50,
  padBottom: 80,
  nodes: {
    // Client side. psql sits right of the live-state box that overlays the top left.
    psql: { position: [-5.5, 11, 0] },
    postmaster: { position: [-0.5, 11, 0] },
    hbaRules: { position: [3.4, 12.4, 0], size: [2.6, 0.6, 0] },
    backend: { position: [7.6, 11, 0] },
    workMem: { position: [13, 12.2, 0], size: [3.2, 0.6, 0] },
    maintenanceWorkMem: { position: [13, 11.05, 0], size: [3.2, 0.6, 0] },
    tempBuffers: { position: [13, 9.9, 0], size: [3.2, 0.6, 0] },

    // Server box and shared memory.
    server: { position: [-3, 3.35, 0], size: [28, 9.9, 0] },
    sharedMemory: { position: [-3, 5.45, 0], size: [26.8, 3.7, 0] },
    xactBuffers: { position: [-13.4, 4.9, 0], size: [2.6, 1.2, 0] },
    lockTable: { position: [-9.6, 4.9, 0], size: [2.6, 1.2, 0] },
    walBuffers: { position: [-5.2, 5.1, 0] },
    sharedBuffers: { position: [3.6, 4.95, 0], size: [8, 2.1, 0] },

    // Background processes, two rows.
    checkpointer: { position: [-14.4, 1.9, 0] },
    bgwriter: { position: [-9.8, 1.9, 0] },
    walwriter: { position: [-5.2, 1.9, 0] },
    autovacLauncher: { position: [-0.6, 1.9, 0] },
    autovacWorker: { position: [4, 1.9, 0] },
    archiver: { position: [8.4, 1.9, 0] },
    walsender: { position: [-14.4, -0.4, 0] },
    logicalLauncher: { position: [-9.8, -0.4, 0] },
    ioWorkers: { position: [-5.2, -0.4, 0] },
    walreceiver: { position: [14.6, 1.9, 0] },
    startupProc: { position: [14.6, -0.4, 0] },

    // Operating system.
    kernel: { position: [0, -3.85, 0], size: [34, 3, 0] },
    osCache: { position: [3.6, -4.15, 0], size: [8, 1.7, 0] },

    // PGDATA.
    pgdata: { position: [0, -9.1, 0], size: [34, 5.8, 0] },
    baseDir: { position: [5.5, -8.85, 0], size: [15.4, 3.6, 0] },
    relHeap: { position: [-0.5, -9.4, 0] },
    relFsm: { position: [2.6, -9.5, 0] },
    relVm: { position: [4.4, -9.5, 0] },
    relIndex: { position: [7.4, -9.45, 0] },
    relToast: { position: [11, -9.45, 0] },
    globalDir: { position: [-14.2, -8.2, 0] },
    walFiles: { position: [-9.6, -8.2, 0] },
    xactDir: { position: [-5.4, -8.2, 0] },
    tblspcDir: { position: [-14.2, -10.7, 0] },
    confFiles: { position: [-9.6, -10.7, 0] },
    hbaFile: { position: [-5.4, -10.7, 0] },
    archiveDest: { position: [15, -9.5, 0] },
  },
}

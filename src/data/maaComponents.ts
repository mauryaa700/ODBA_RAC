import type { OracleComponent, Vec3 } from '../types'
import { DG_SITE_CENTER, dgComponents, dgId } from './dgComponents'
import { RAC_KINDS, racComponents, racId, type RacKind } from './racComponents'

/**
 * Components of the MAA scene (Data Guard → MAA). Each one REUSES the description, details and
 * parameters of the matching RAC or Data Guard component, scaled down and placed on two sites:
 * a 2-node RAC primary in Mumbai and a 2-node RAC standby in Hyderabad, joined by the WAN,
 * plus the Backup & Recovery vault and a delayed-apply standby. Registered in componentById
 * (click → details, camera flights, packet paths); drawn only while an 'maa' scenario is open.
 */

export type MaaSiteId = 'mum' | 'hyd'
export type MaaNodeKind = 'node' | 'sga' | 'lms' | 'lgwr' | 'smon'
export type MaaSiteKind = 'ic' | 'asm' | 'data' | 'redo' | 'srl' | 'tt' | 'rfs' | 'mrp' | 'scan'

export const MAA_SITE_X: Record<MaaSiteId, number> = { mum: DG_SITE_CENTER.mum[0], hyd: DG_SITE_CENTER.hyd[0] }
/** +1 = towards the other site (the WAN side). */
const INNER: Record<MaaSiteId, number> = { mum: 1, hyd: -1 }
const SITE_NAME: Record<MaaSiteId, string> = { mum: 'Mumbai (primary site)', hyd: 'Hyderabad (standby site)' }
export const MAA_NODE_DX = 3.3
export const MAA_NODE_Z = 0.6

export const maaNodeId = (site: MaaSiteId, n: 1 | 2, kind: MaaNodeKind = 'node') => (kind === 'node' ? `maa-${site}-n${n}` : `maa-${site}-n${n}-${kind}`)
export const maaId = (site: MaaSiteId, kind: MaaSiteKind) => `maa-${site}-${kind}`

export const MAA_VAULT_POS: Vec3 = [-18.6, 0, 12.6]
export const MAA_HYD2_POS: Vec3 = [17, 0, 12.6]
export const MAA_CLIENTS_POS: Vec3 = [0, 0, 11]
export const MAA_FRA_POS: Vec3 = [-22.6, 0, 12.6]
export const MAA_RMAN_POS: Vec3 = [-17.0, 0, 12.6]
export const MAA_BIN_POS: Vec3 = [-21.6, 0, 3.4]

const rac = (id: string) => racComponents.find((c) => c.id === id)!
const dg = (id: string) => dgComponents.find((c) => c.id === id)!

function from(base: OracleComponent, patch: Partial<OracleComponent> & Pick<OracleComponent, 'id' | 'position'>): OracleComponent {
  return { ...base, relatedIds: [], interviewQuestion: undefined, labelOffset: undefined, isContainer: undefined, ...patch, module: ['maa'] }
}

export function maaNodePos(site: MaaSiteId, n: 1 | 2): Vec3 {
  return [MAA_SITE_X[site] + (n === 1 ? -MAA_NODE_DX : MAA_NODE_DX), 1.9, MAA_NODE_Z]
}

const PROC: Record<'lms' | 'lgwr' | 'smon', number> = { lms: -1.25, lgwr: 0, smon: 1.25 }

function siteComponents(site: MaaSiteId): OracleComponent[] {
  const cx = MAA_SITE_X[site]
  const i = INNER[site]
  const where = SITE_NAME[site]
  const nodes = ([1, 2] as const).flatMap((n): OracleComponent[] => {
    const [x, , z] = maaNodePos(site, n)
    const base = rac(racId(n, 'node'))
    return [
      from(base, {
        id: maaNodeId(site, n),
        name: `${site} node${n} (instance orcl${n}) · ${where}`,
        shortName: `node${n} · orcl${n}`,
        position: [x, 1.9, z],
        size: [4.5, 3.4, 3.0],
        labelOffset: [0, -1.62, 1.75],
        isContainer: true,
        relatedIds: [maaNodeId(site, n, 'lms'), maaNodeId(site, n, 'smon')],
      }),
      from(rac(racId(n, 'sga')), { id: maaNodeId(site, n, 'sga'), name: `SGA · ${site} orcl${n}`, shortName: 'SGA', position: [x, 2.95, z], size: [4.0, 0.1, 2.5] }),
      ...(['lms', 'lgwr', 'smon'] as const).map((k) =>
        from(rac(racId(n, k as RacKind)), {
          id: maaNodeId(site, n, k),
          name: `${RAC_KINDS[k as RacKind].name} · ${site} orcl${n}`,
          shortName: RAC_KINDS[k as RacKind].shortName,
          position: [x + PROC[k], 1.25, z],
          size: [0.34, 0.34, 0.34],
        }),
      ),
    ]
  })
  return [
    ...nodes,
    from(rac('rac-interconnect'), { id: maaId(site, 'ic'), name: `Private interconnect · ${where}`, shortName: 'interconnect', position: [cx, 0.55, MAA_NODE_Z], size: [1.3, 0.35, 0.9] }),
    from(rac('rac-asm-data'), {
      id: maaId(site, 'asm'),
      name: `ASM +DATA · ${where}`,
      shortName: `ASM +DATA (${site})`,
      position: [cx, 0.1, -4.1],
      size: [13.2, 0.14, 2.9],
      labelOffset: [-i * 4.9, 0.25, 1.75],
      isContainer: true,
      description:
        site === 'mum'
          ? 'The primary cluster\'s shared storage: ONE copy of the database (data files, control files, one redo thread per instance, UNDOTBS1/2). Both RAC instances use it, so it is protected by RAC only against server failures, not against its own loss or corruption.'
          : 'The standby cluster\'s own storage: a SEPARATE physical copy of the database, kept up to date by Redo Apply. It shares nothing with Mumbai, which is why it survives a Mumbai disaster or a corrupt block there.',
    }),
    from(rac('rac-datafiles'), { id: maaId(site, 'data'), name: `Data files + control files · ${site}`, shortName: 'Data files', position: [cx - i * 3.8, 0.6, -4.1], size: [0.36, 0.8, 0] }),
    from(rac('rac-redo1'), {
      id: maaId(site, 'redo'),
      name: `Online redo logs, threads 1 and 2 · ${site}`,
      shortName: 'Redo threads 1+2',
      position: [cx - i * 0.9, 0.6, -4.1],
      size: [0.34, 0.75, 0],
      description: 'One redo thread per RAC instance (thread 1 = orcl1, thread 2 = orcl2). After a node crash, the surviving instance recovers the failed one from ITS thread. Data Guard ships the redo of BOTH threads to the standby.',
    }),
    from(dg(dgId(site, 'srl')), { id: maaId(site, 'srl'), shortName: 'Standby redo logs', position: [cx + i * 2.4, 0.6, -4.1], size: [0.34, 0.75, 0] }),
    from(dg(dgId(site, 'transport')), { id: maaId(site, 'tt'), position: [cx + i * 6.5, 1.15, -0.9], size: [0.4, 0.4, 0.4] }),
    from(dg(dgId(site, 'rfs')), { id: maaId(site, 'rfs'), position: [cx + i * 6.5, 1.15, -2.7], size: [0.4, 0.4, 0.4] }),
    from(dg(dgId(site, 'mrp')), {
      id: maaId(site, 'mrp'),
      position: [cx + i * 4.6, 1.15, -2.3],
      size: [0.4, 0.4, 0.4],
      details: [...dg(dgId(site, 'mrp')).details, 'In a RAC standby, MRP0 runs on ONE instance (the apply instance); the other instances can be open read-only for queries (Active Data Guard).'],
    }),
    from(rac('rac-scan1'), {
      id: maaId(site, 'scan'),
      name: `SCAN listeners (3) · ${where}`,
      shortName: `SCAN · ${site}-scan`,
      shape: 'box',
      position: [cx, 0.45, 4.7],
      size: [3.8, 0.5, 0.8],
      color: '#c4b5fd',
      description: `Single Client Access Name of the ${site === 'mum' ? 'primary' : 'standby'} cluster: three listeners on one DNS name. Clients list BOTH sites' SCAN names in their connect string; role-based services only run where the database is PRIMARY, so clients land on the right site after a failover.`,
    }),
  ]
}

export const maaComponents: OracleComponent[] = [
  ...siteComponents('mum'),
  ...siteComponents('hyd'),
  from(dg('dg-wan'), {
    id: 'maa-wan',
    name: 'WAN link: Data Guard redo transport (Mumbai ↔ Hyderabad)',
    shortName: 'WAN · redo transport',
    position: [0, 1.6, -1.8],
    size: [14, 0.4, 0.4],
    relatedIds: ['maa-mum-tt', 'maa-hyd-rfs'],
  }),
  {
    id: 'maa-vault',
    name: 'Backup & Recovery (RMAN, Fast Recovery Area, restore points)',
    shortName: 'Backup & Recovery',
    layer: 'storage',
    family: 'container',
    shape: 'box',
    position: [MAA_VAULT_POS[0], 1.3, MAA_VAULT_POS[2]],
    size: [9.6, 2.6, 3.4],
    color: '#fbbf24',
    description:
      'The protection against mistakes that RAC and Data Guard copy faithfully. RMAN backups (disk and tape, ideally also off-site / in the cloud) and the Fast Recovery Area with flashback logs, archived logs and restore points.',
    details: [
      'Bronze tier of MAA: every database needs this, even with RAC and Data Guard.',
      'Look at it: V$RMAN_BACKUP_JOB_DETAILS, V$RECOVERY_AREA_USAGE, V$RESTORE_POINT, V$FLASHBACK_DATABASE_LOG.',
    ],
    parameters: [
      { name: 'DB_RECOVERY_FILE_DEST', description: 'Location of the Fast Recovery Area.', example: "ALTER SYSTEM SET db_recovery_file_dest='+RECO' SID='*';" },
      { name: 'DB_FLASHBACK_RETENTION_TARGET', description: 'How far back (minutes) Flashback Database should be able to go.', example: 'ALTER SYSTEM SET db_flashback_retention_target=1440;' },
    ],
    relatedIds: ['maa-rman', 'maa-fra'],
    isContainer: true,
    module: ['maa'],
  },
  {
    id: 'maa-rman',
    name: 'RMAN backups (level 0 + level 1, disk and tape)',
    shortName: 'RMAN backups',
    layer: 'storage',
    family: 'file',
    shape: 'box',
    position: [MAA_RMAN_POS[0], 1.0, MAA_RMAN_POS[2]],
    size: [2.4, 1.6, 1.6],
    color: '#fbbf24',
    description:
      'Backups taken by RMAN, plus the archived redo needed to roll them forward. They can restore a whole database, a tablespace, a single block (block media recovery) or, since 12c, a single table to a point in time (RECOVER TABLE).',
    details: ['RMAN only helps if the backups are valid and every archived log since the backup exists: test restores regularly (RESTORE … VALIDATE).', 'Look at it: V$RMAN_BACKUP_JOB_DETAILS, LIST BACKUP SUMMARY.'],
    parameters: [{ name: 'CONFIGURE RETENTION POLICY', description: 'How long RMAN keeps backups.', example: 'RMAN> CONFIGURE RETENTION POLICY TO RECOVERY WINDOW OF 7 DAYS;' }],
    relatedIds: ['maa-vault'],
    module: ['maa'],
  },
  {
    id: 'maa-fra',
    name: 'Fast Recovery Area: flashback logs',
    shortName: 'Flashback logs (FRA)',
    layer: 'storage',
    family: 'file',
    shape: 'cylinder',
    position: [MAA_FRA_POS[0], 1.0, MAA_FRA_POS[2]],
    size: [0.8, 1.8, 0],
    color: '#f59e0b',
    description:
      'With Flashback Database ON, the database writes before-images of changed blocks to flashback logs in the Fast Recovery Area. FLASHBACK DATABASE uses them to rewind the WHOLE database to an earlier SCN or restore point in minutes, without restoring backups.',
    details: [
      'Must be enabled BEFORE the mistake: ALTER DATABASE FLASHBACK ON. Otherwise you get ORA-38726.',
      'A guaranteed restore point keeps the logs needed to go back to it even if flashback logging is off.',
      'Data Guard uses it too: reinstating a failed primary after a failover needs Flashback Database.',
    ],
    parameters: [{ name: 'DB_FLASHBACK_RETENTION_TARGET', description: 'Target window, in minutes, for Flashback Database.' }],
    relatedIds: ['maa-vault'],
    module: ['maa'],
  },
  {
    id: 'maa-recyclebin',
    name: 'Recycle bin (in the tablespace)',
    shortName: 'Recycle bin',
    layer: 'storage',
    family: 'file',
    shape: 'box',
    position: [MAA_BIN_POS[0], 0.6, MAA_BIN_POS[2]],
    size: [0.9, 1.0, 0.9],
    color: '#94a3b8',
    description:
      'A dropped table is not removed at once: it is renamed to BIN$… and kept in its tablespace until the space is needed. FLASHBACK TABLE … TO BEFORE DROP brings it back in seconds.',
    details: [
      'Only works when RECYCLEBIN=ON (the default) and the table was NOT dropped with PURGE.',
      'Look at it: SELECT object_name, original_name, droptime FROM user_recyclebin; or SHOW RECYCLEBIN.',
    ],
    parameters: [{ name: 'RECYCLEBIN', description: 'ON (default) keeps dropped tables in the recycle bin.', example: "ALTER SESSION SET recyclebin = ON;" }],
    relatedIds: ['maa-mum-data'],
    module: ['maa'],
  },
  {
    id: 'maa-hyd2',
    name: 'hyd2: delayed-apply standby (DelayMins = 60)',
    shortName: 'hyd2 · delayed standby',
    layer: 'instance',
    family: 'container',
    shape: 'box',
    position: [MAA_HYD2_POS[0], 1.2, MAA_HYD2_POS[2]],
    size: [5, 2.4, 3],
    color: '#2dd4bf',
    description:
      'A second physical standby that RECEIVES redo at once but APPLIES it only after a delay (DelayMins). A mistake made less than an hour ago has not reached its data files yet, so the old data can be copied back from it.',
    details: [
      'Set it with DGMGRL> EDIT DATABASE hyd2 SET PROPERTY DelayMins=60; (or DELAY= on LOG_ARCHIVE_DEST_n).',
      'Not a failover target for zero data loss: it would first have to apply the backlog.',
      'Look at it: V$DATAGUARD_STATS (apply lag ≈ 60 min by design).',
    ],
    parameters: [{ name: 'DelayMins (broker property)', description: 'Minutes Redo Apply waits before applying received redo.', example: 'DGMGRL> EDIT DATABASE hyd2 SET PROPERTY DelayMins=60;' }],
    relatedIds: ['maa-wan'],
    module: ['maa'],
  },
  {
    id: 'maa-clients',
    name: 'Application users',
    shortName: 'Users',
    layer: 'client',
    family: 'client',
    shape: 'box',
    position: [MAA_CLIENTS_POS[0], 0.6, MAA_CLIENTS_POS[2]],
    size: [5, 1.2, 2],
    color: '#a78bfa',
    description:
      'Application users connected through SCAN to role-based services. Green: working. Gray: lost their database. They reconnect automatically (FAN + Application Continuity / TAF) to another instance after a node failure, or to the other site after a Data Guard role change.',
    details: ['The connect string lists both sites\' SCAN names; only the PRIMARY offers the OLTP and REPORTS services.'],
    parameters: [],
    relatedIds: ['maa-mum-scan', 'maa-hyd-scan'],
    module: ['maa'],
  },
]

/** Ids drawn by the shared ComponentNode (the vault, bin, FRA, hyd2 and users are drawn by the MAA scene). */
export const MAA_CUSTOM_IDS = new Set(['maa-vault', 'maa-rman', 'maa-fra', 'maa-recyclebin', 'maa-hyd2', 'maa-clients', 'maa-wan'])

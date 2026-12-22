import type { CaseDef } from './types'
import { caseConnections } from './01-connections'
import { caseBloat } from './02-bloat'
import { caseMissingIndex } from './03-missing-index'
import { caseIdleTx } from './04-idle-in-transaction'
import { caseLockPileup } from './05-lock-pileup'
import { caseCheckpoints } from './06-checkpoints'
import { caseSlotDisk } from './07-slot-disk'
import { caseStaleStats } from './08-stale-stats'
import { caseWraparound } from './09-wraparound'

/** The Troubleshoot tab's cases, easiest first. */
export const cases: CaseDef[] = [caseConnections, caseBloat, caseMissingIndex, caseIdleTx, caseLockPileup, caseCheckpoints, caseSlotDisk, caseStaleStats, caseWraparound]
export const caseById: Record<string, CaseDef> = Object.fromEntries(cases.map((c) => [c.id, c]))
export type { CaseDef } from './types'

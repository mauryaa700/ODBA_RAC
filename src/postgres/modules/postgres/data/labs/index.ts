import type { LabInfo } from '../../../types'
import { bloatInfo } from './bloat'
import { lockInfo } from './locks'
import { mvccInfo } from './mvcc'
import { walInfo } from './wal'
import { wrapInfo } from './wraparound'

/** The Labs page cards, in learning order. */
export const labs: LabInfo[] = [mvccInfo, bloatInfo, wrapInfo, lockInfo, walInfo]
export const labsById: Record<string, LabInfo> = Object.fromEntries(labs.map((l) => [l.id, l]))

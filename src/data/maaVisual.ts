import { dbByName } from '../simulation/dataGuardSimulator'
import { nodeById } from '../simulation/racSimulator'
import type { MaaSite, MaaState } from '../simulation/maaOrchestrator'
import type { Availability } from '../store/useExplorerStore'
import { tr } from '../i18n'

/**
 * normal | closed (dimmed) for one MAA component, from the orchestrator state: dead nodes and a
 * dark site dim; redo transport only runs on the primary, RFS and MRP only on the standby.
 */
export function maaAvailability(s: MaaState, id: string): Availability {
  const m = /^maa-(mum|hyd)-(.+)$/.exec(id)
  if (!m) return 'normal'
  const site = m[1] as MaaSite
  const kind = m[2]
  const db = dbByName(s.dg, site)
  const siteUp = s.storageUp[site] && !!db?.siteUp
  if (!siteUp) return 'closed'
  const node = /^n(\d)/.exec(kind)
  if (node) {
    const n = nodeById(s.rac[site], Number(node[1]))
    return n && n.state === 'UP' && n.powered ? 'normal' : 'closed'
  }
  const primary = db?.role === 'PRIMARY' && !db.needsReinstate
  if (kind === 'tt') return primary && db?.openMode === 'READ WRITE' ? 'normal' : 'closed'
  if (kind === 'rfs' || kind === 'srl') return !primary && !db?.needsReinstate ? 'normal' : 'closed'
  if (kind === 'mrp') return !primary && !db?.needsReinstate && db?.applyOn ? 'normal' : 'closed'
  return 'normal'
}

export function maaNodeLabel(s: MaaState, site: MaaSite, n: 1 | 2): string {
  const node = nodeById(s.rac[site], n)
  if (!s.storageUp[site]) return tr('maaVisual.siteDown')
  if (!node) return '—'
  if (!node.powered) return node.state === 'UP' ? tr('maaVisual.crashedHeartbeatsLost') : 'down'
  if (s.maintenance && s.maintenance.method === 'rolling') return tr('maaVisual.upPatchedRolling')
  if (node.state === 'UP') return 'UP'
  return node.state
}

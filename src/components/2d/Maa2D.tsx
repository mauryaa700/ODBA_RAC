import { dbByName, linkOk, primaryOpen } from '../../simulation/dataGuardSimulator'
import { nodeById } from '../../simulation/racSimulator'
import { maaUsers, MAA_SITES, ordersAt, type MaaSite, type MaaState, type MaaWhere } from '../../simulation/maaOrchestrator'
import { maaNodeLabel } from '../../data/maaVisual'
import { getActiveMaa, useExplorerStore } from '../../store/useExplorerStore'
import { tr } from '../../i18n'

/** 2D view of the MAA deployment (fallback for devices without WebGL). */
const W = 1100
const H = 640
const SITE_X: Record<MaaSite, number> = { mum: 60, hyd: 620 }
const SITE_W = 420

export default function Maa2D() {
  const maa = useExplorerStore((s) => getActiveMaa(s))
  if (!maa) return null
  const flowing = primaryOpen(maa.dg) && linkOk(maa.dg)
  const users = maaUsers(maa)
  const userSite = users.find((u) => u.state !== 'lost')?.site
  return (
    <div className="absolute inset-0 overflow-auto bg-surface-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full min-h-[460px] w-full min-w-[700px]" role="img" aria-label={tr('maa2D.maaDiagramRacPrimaryInMumbai')}>
        {MAA_SITES.map((site) => (
          <Site key={site} maa={maa} site={site} />
        ))}
        {/* WAN */}
        <line x1={SITE_X.mum + SITE_W} y1={250} x2={SITE_X.hyd} y2={250} stroke={flowing ? '#38bdf8' : '#ef4444'} strokeWidth={4} strokeDasharray={flowing ? '10 6' : '4 6'} className={flowing ? 'oae-pulse' : ''} />
        <text x={W / 2} y={238} textAnchor="middle" fill={flowing ? '#7dd3fc' : '#fca5a5'} fontSize={13} fontWeight={600}>
          {flowing ? tr('maa2D.dataGuardRedo', { transport: maa.dg.transport }) : tr('maa2D.noRedoTransport')}
        </text>
        {/* Backup & Recovery vault */}
        <rect x={60} y={470} width={420} height={110} rx={10} fill="#2a1a05" stroke="#fbbf24" strokeOpacity={0.7} />
        <text x={75} y={492} fill="#fde68a" fontSize={13} fontWeight={700}>
          BACKUP &amp; RECOVERY
        </text>
        <text x={75} y={515} fill="#fcd34d" fontSize={12}>
          {tr('maa2D.rmanBackups')} {maa.backups.valid ? tr('maa2D.valid') : 'INVALID'} {tr('maa2D.flashbackLogsFra')} {maa.flashbackLogging ? 'ON' : 'OFF'}
        </text>
        <text x={75} y={537} fill="#fcd34d" fontSize={12}>{tr('maa2D.restorePoints', { v1: maa.restorePoints.map((r) => r.name).join(', ') || 'none' })}</text>
        <text x={75} y={559} fill="#cbd5e1" fontSize={12}>
          {tr('maa2D.recycleBin')} {maa.recycleBin.enabled ? 'ON' : 'OFF'}: {maa.recycleBin.objects.map((o) => `${o.name} (${o.original})`).join(', ') || tr('maa2D.empty')}
        </text>
        {/* hyd2 */}
        {maa.delayed.enabled && (
          <g>
            <rect x={620} y={470} width={420} height={110} rx={10} fill="#052a26" stroke="#2dd4bf" strokeOpacity={0.7} />
            <text x={635} y={492} fill="#5eead4" fontSize={13} fontWeight={700}>{tr('maa2D.hyd2DelayedStandbyDelaymins', { delayMins: maa.delayed.delayMins })}</text>
            <text x={635} y={515} fill="#99f6e4" fontSize={12}>{tr('maa2D.receivesRedoNowAppliesItMinutes', { delayMins: maa.delayed.delayMins })}</text>
            <Orders maa={maa} where="hyd2" x={635} y={545} />
          </g>
        )}
        {/* users */}
        <g>
          {users.map((u, i) => (
            <circle key={u.id} cx={470 + i * 22} cy={610} r={8} fill={u.state === 'lost' ? '#64748b' : '#22c55e'} />
          ))}
          <text x={660} y={615} fill="#c4b5fd" fontSize={12}>
            {tr('maa2D.users')} {users.filter((u) => u.state !== 'lost').length}/{users.length} {tr('maa2D.working')}{userSite ? ` ${tr('maa2D.viaScan', { userSite })}` : ''}
          </text>
        </g>
        {maa.headline && (
          <g>
            <rect x={W / 2 - 330} y={20} width={660} height={40} rx={8} fill={maa.headline.level === 'error' ? '#450a0a' : maa.headline.level === 'ok' ? '#052e16' : '#422006'} stroke={maa.headline.level === 'error' ? '#f87171' : maa.headline.level === 'ok' ? '#4ade80' : '#fbbf24'} strokeWidth={2} />
            <text x={W / 2} y={46} textAnchor="middle" fill="#fff" fontSize={16} fontWeight={800}>
              {maa.headline.text}
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}

function Site({ maa, site }: { maa: MaaState; site: MaaSite }) {
  const x = SITE_X[site]
  const db = dbByName(maa.dg, site)
  const down = !maa.storageUp[site]
  const primary = db?.role === 'PRIMARY' && !db.needsReinstate
  const stroke = down ? '#f87171' : primary ? '#38bdf8' : '#34d399'
  return (
    <g>
      <rect x={x} y={90} width={SITE_W} height={340} rx={12} fill={down ? '#1f0a0a' : '#0b1733'} stroke={stroke} strokeWidth={2} />
      <text x={x + 15} y={115} fill="#fff" fontSize={15} fontWeight={700}>
        {site === 'mum' ? tr('maa2D.primaryMumbai') : tr('maa2D.standbyHyderabad')} {primary ? '👑' : ''}
      </text>
      <text x={x + 15} y={135} fill={stroke} fontSize={12}>
        {down ? tr('maa2D.siteDownSimulatedFloodFire') : db?.needsReinstate ? tr('maa2D.failedPrimaryNeedsReinstate') : `${db?.role} · ${db?.openMode}`}
      </text>
      {([1, 2] as const).map((n) => {
        const node = nodeById(maa.rac[site], n)
        const ok = !!node && node.powered && node.state === 'UP' && !down
        const nx = x + 20 + (n - 1) * 200
        return (
          <g key={n}>
            <rect x={nx} y={155} width={180} height={110} rx={8} fill={ok ? '#0f2a4a' : '#2a0f14'} stroke={ok ? '#a9c4ff' : '#f87171'} />
            <text x={nx + 10} y={178} fill="#e2e8f0" fontSize={13} fontWeight={600}>{tr('maa2D.nodeOrcl', { n, n2: n })}</text>
            <text x={nx + 10} y={198} fill={ok ? '#86efac' : '#fca5a5'} fontSize={11}>
              {maaNodeLabel(maa, site, n)}
            </text>
            <text x={nx + 10} y={220} fill="#fdba74" fontSize={11}>
              LMS · LGWR · SMON
            </text>
          </g>
        )
      })}
      <rect x={x + 20} y={290} width={SITE_W - 40} height={70} rx={8} fill="#0c2018" stroke="#35d07f" strokeOpacity={0.6} />
      <text x={x + 30} y={312} fill="#86efac" fontSize={12}>
        {tr('maa2D.asmDataDataFilesRedoThreads')}
      </text>
      <Orders maa={maa} where={site} x={x + 30} y={340} />
      <text x={x + 15} y={410} fill="#c4b5fd" fontSize={12}>{tr('maa2D.scanScan3Listeners', { site })}</text>
    </g>
  )
}

function Orders({ maa, where, x, y }: { maa: MaaState; where: MaaWhere; x: number; y: number }) {
  if (!maa.ops.some((o) => o.table === 'ORDERS')) return null
  const t = ordersAt(maa, where)
  if (!t) return null
  return (
    <text x={x} y={y} fill={t.present ? '#4ade80' : '#f87171'} fontSize={12} fontWeight={700}>
      {t.present ? tr('maa2D.ordersRows', { v0: t.rows.toLocaleString('en-US') }) : tr('maa2D.ordersDropped')}
    </text>
  )
}
